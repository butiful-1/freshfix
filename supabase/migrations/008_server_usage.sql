-- Run in Supabase Dashboard → SQL Editor. Safe to run more than once.
--
-- Server-side usage accounting for the paid AI routes (/api/transform,
-- /api/generate-image, /api/suggest, /api/sync-recipe).
--
-- Before this migration the monthly allowance (5 / 50 / 150 transformations)
-- lived only in the app: the browser counted and wrote profiles.swaps_used
-- itself, and the routes accepted requests from anyone. After it:
--
--   1. usage_events is a server-only ledger. Each paid request RESERVES a row
--      before the provider is called and is then COMMITTED (success) or
--      RELEASED (failure / client gone). A reservation that is never finished
--      (crash, platform kill) stops counting after 4 minutes, so a failed
--      recipe can never consume a transformation.
--   2. usage_begin() checks rate limits and the monthly allowance and inserts
--      the reservation under a per-actor advisory lock, so concurrent requests
--      cannot overshoot the allowance.
--   3. profiles.swaps_used stays the number the apps display. The server
--      increments it on commit. Signed-in users can no longer lower or reset it
--      themselves, except for the monthly rollover the installed apps perform.
--   4. Requests without a sign-in token (app versions released before this
--      change) go through a small, hard-capped "legacy lane" that can be closed
--      without a deploy: update public.usage_settings set legacy_lane = false;

-- ── 1. Ledger ──────────────────────────────────────────────────────────────
create table if not exists public.usage_events (
  request_id  uuid primary key,
  user_id     uuid references auth.users(id) on delete cascade,  -- null = legacy lane
  actor       text not null,            -- 'u:<user id>' or 'ip:<hash>'
  kind        text not null check (kind in ('transform', 'image', 'suggest', 'sync')),
  status      text not null default 'reserved' check (status in ('reserved', 'committed', 'released')),
  month       text not null,            -- 'YYYY-MM' (UTC) the request belongs to
  parent_id   uuid,                     -- image → the transformation it illustrates
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists usage_events_actor_idx  on public.usage_events (actor, kind, created_at);
create index if not exists usage_events_legacy_idx on public.usage_events (kind, created_at) where user_id is null;
create index if not exists usage_events_parent_idx on public.usage_events (parent_id) where parent_id is not null;

alter table public.usage_events enable row level security;   -- no policies: service role only
revoke all on public.usage_events from anon, authenticated;

create table if not exists public.usage_settings (
  id          boolean primary key default true check (id),
  legacy_lane boolean not null default true
);
insert into public.usage_settings (id) values (true) on conflict (id) do nothing;
alter table public.usage_settings enable row level security;
revoke all on public.usage_settings from anon, authenticated;

-- ── 2. Reserve ─────────────────────────────────────────────────────────────
-- Returns jsonb: { ok, reason?, used?, limit?, month, duplicate? }
--   reason: 'limit' (monthly allowance), 'rate' (too many requests),
--           'legacy_closed' (sign-in now required)
-- p_month_limit is only used for kind = 'transform' with a user; null = no cap.
create or replace function public.usage_begin(
  p_request_id  uuid,
  p_user_id     uuid,
  p_actor       text,
  p_kind        text,
  p_month_limit integer default null,
  p_parent_id   uuid default null
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_now       timestamptz := now();
  v_month     text := to_char(v_now at time zone 'utc', 'YYYY-MM');
  v_live      interval := interval '4 minutes';
  v_existing  public.usage_events%rowtype;
  v_burst     integer;   -- allowed per 10 minutes
  v_day       integer;   -- allowed per 24 hours
  v_global    integer;   -- legacy lane: allowed per 24 hours across everyone
  v_n         integer;
  v_committed integer := 0;
  v_reserved  integer := 0;
  v_parent    uuid := null;
begin
  if p_kind not in ('transform', 'image', 'suggest', 'sync') then
    raise exception 'unknown usage kind %', p_kind;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_actor, 0));

  select * into v_existing from public.usage_events where request_id = p_request_id;
  if found then
    return jsonb_build_object('ok', v_existing.status <> 'released', 'duplicate', true, 'month', v_existing.month);
  end if;

  if p_user_id is null then
    if not coalesce((select legacy_lane from public.usage_settings where id), false) then
      return jsonb_build_object('ok', false, 'reason', 'legacy_closed', 'month', v_month);
    end if;
    v_burst := null;
    select case p_kind when 'transform' then 5 when 'image' then 8 when 'suggest' then 8 else 10 end,
           case p_kind when 'transform' then 60 when 'image' then 90 when 'suggest' then 80 else 100 end
      into v_day, v_global;
    select count(*) into v_n from public.usage_events
     where user_id is null and kind = p_kind and created_at > v_now - interval '24 hours'
       and (status = 'committed' or (status = 'reserved' and created_at > v_now - v_live));
    if v_n >= v_global then
      return jsonb_build_object('ok', false, 'reason', 'rate', 'scope', 'legacy_global', 'month', v_month);
    end if;
  else
    select case p_kind when 'transform' then 6 when 'image' then 8 when 'suggest' then 10 else 15 end,
           case p_kind when 'transform' then null when 'image' then 30 when 'suggest' then 40 else 60 end
      into v_burst, v_day;
  end if;

  if v_burst is not null then
    select count(*) into v_n from public.usage_events
     where actor = p_actor and kind = p_kind and created_at > v_now - interval '10 minutes'
       and (status = 'committed' or (status = 'reserved' and created_at > v_now - v_live));
    if v_n >= v_burst then
      return jsonb_build_object('ok', false, 'reason', 'rate', 'scope', 'burst', 'month', v_month);
    end if;
  end if;

  if v_day is not null then
    select count(*) into v_n from public.usage_events
     where actor = p_actor and kind = p_kind and created_at > v_now - interval '24 hours'
       and (status = 'committed' or (status = 'reserved' and created_at > v_now - v_live));
    if v_n >= v_day then
      return jsonb_build_object('ok', false, 'reason', 'rate', 'scope', 'day', 'month', v_month);
    end if;
  end if;

  -- An image may name the transformation it belongs to; at most 3 images
  -- (the first one plus two retries) are generated per transformation.
  if p_kind = 'image' and p_parent_id is not null then
    select request_id into v_parent from public.usage_events
     where request_id = p_parent_id and actor = p_actor and kind = 'transform';
    if v_parent is not null then
      select count(*) into v_n from public.usage_events
       where parent_id = v_parent and kind = 'image'
         and (status = 'committed' or (status = 'reserved' and created_at > v_now - v_live));
      if v_n >= 3 then
        return jsonb_build_object('ok', false, 'reason', 'rate', 'scope', 'per_recipe', 'month', v_month);
      end if;
    end if;
  end if;

  -- Monthly allowance (transformations by signed-in users).
  if p_kind = 'transform' and p_user_id is not null then
    select case when swaps_month = v_month then coalesce(swaps_used, 0) else 0 end
      into v_committed from public.profiles where id = p_user_id;
    v_committed := coalesce(v_committed, 0);
    select count(*) into v_reserved from public.usage_events
     where actor = p_actor and kind = 'transform' and month = v_month
       and status = 'reserved' and created_at > v_now - v_live;
    if p_month_limit is not null and v_committed + v_reserved >= p_month_limit then
      return jsonb_build_object('ok', false, 'reason', 'limit', 'used', v_committed, 'limit', p_month_limit, 'month', v_month);
    end if;
  end if;

  insert into public.usage_events (request_id, user_id, actor, kind, month, parent_id)
  values (p_request_id, p_user_id, p_actor, p_kind, v_month, v_parent);

  return jsonb_build_object('ok', true, 'used', v_committed, 'limit', p_month_limit, 'month', v_month);
end;
$$;

-- ── 3. Commit or release ───────────────────────────────────────────────────
-- Returns jsonb: { status, used? }. Finishing twice is harmless.
create or replace function public.usage_finish(p_request_id uuid, p_success boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_row  public.usage_events%rowtype;
  v_used integer := null;
begin
  select * into v_row from public.usage_events where request_id = p_request_id for update;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if v_row.status <> 'reserved' then
    return jsonb_build_object('status', v_row.status, 'duplicate', true);
  end if;

  if not p_success then
    update public.usage_events set status = 'released', finished_at = now() where request_id = p_request_id;
    return jsonb_build_object('status', 'released');
  end if;

  update public.usage_events set status = 'committed', finished_at = now() where request_id = p_request_id;

  if v_row.kind = 'transform' and v_row.user_id is not null then
    update public.profiles
       set swaps_used  = case when swaps_month = v_row.month then coalesce(swaps_used, 0) + 1 else 1 end,
           swaps_month = v_row.month
     where id = v_row.user_id
     returning swaps_used into v_used;
  end if;

  return jsonb_build_object('status', 'committed', 'used', v_used);
end;
$$;

revoke all on function public.usage_begin(uuid, uuid, text, text, integer, uuid) from public, anon, authenticated;
revoke all on function public.usage_finish(uuid, boolean) from public, anon, authenticated;
grant execute on function public.usage_begin(uuid, uuid, text, text, integer, uuid) to service_role;
grant execute on function public.usage_finish(uuid, boolean) to service_role;

-- ── 4. Guard the displayed counter ─────────────────────────────────────────
-- The server (service role) and the dashboard may write anything. A signed-in
-- user may only make the two changes the installed apps make:
--   • count one more transformation in the current month (never fewer), and
--   • start a new month at zero once the stored month is in the past.
-- Any other change to these two columns is silently ignored, so older app
-- versions keep working and nobody can hand themselves a fresh allowance.
create or replace function public.protect_profile_usage()
returns trigger
language plpgsql
as $$
declare
  v_now_month  text := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_next_month text := to_char((now() + interval '14 hours') at time zone 'utc', 'YYYY-MM');
begin
  if coalesce(auth.role(), '') = 'service_role'
     or session_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  if new.swaps_used is not distinct from old.swaps_used
     and new.swaps_month is not distinct from old.swaps_month then
    return new;
  end if;

  if new.swaps_month is not distinct from old.swaps_month
     and new.swaps_used = coalesce(old.swaps_used, 0) + 1 then
    return new;                                  -- one more this month
  end if;

  if new.swaps_used = 0
     and new.swaps_month in (v_now_month, v_next_month)
     and coalesce(old.swaps_month, '') < new.swaps_month then
    return new;                                  -- monthly rollover
  end if;

  new.swaps_used  := old.swaps_used;
  new.swaps_month := old.swaps_month;
  return new;
end;
$$;

drop trigger if exists protect_profile_usage on public.profiles;
create trigger protect_profile_usage
  before update on public.profiles
  for each row execute function public.protect_profile_usage();
