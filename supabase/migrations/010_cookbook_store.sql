-- 010 — Website cookbook store (old2new.app/cookbooks). Additive only.
-- Run in Supabase Dashboard → SQL Editor. Safe to run more than once.
--
-- Touches nothing that exists: no change to profiles, plans, usage,
-- saved_recipes, recipe_shares or any subscription table.
--
-- 1) cookbook_orders: one row per cookbook purchase (Stripe, or imported from
--    Shopify). Server-only: RLS on, no policies, anon/authenticated revoked.
--    token_hash = sha256 of the order's download token; the token itself is
--    never stored.
-- 2) Storage bucket "cookbooks": PRIVATE. The PDFs are only reachable through
--    10-minute signed URLs that the server creates after checking a token.

begin;

create table if not exists public.cookbook_orders (
  id                uuid primary key,
  source            text not null check (source in ('stripe', 'shopify', 'manual')),
  stripe_session_id text unique,
  livemode          boolean not null default false,
  email             text not null check (email = lower(email) and char_length(email) between 3 and 254),
  books             text[] not null check (cardinality(books) between 1 and 20),
  amount_total      integer,
  currency          text,
  token_hash        text not null unique check (char_length(token_hash) = 64),
  token_version     integer not null default 1,
  email_sent_at     timestamptz,
  download_count    integer not null default 0,
  last_download_at  timestamptz,
  revoked_at        timestamptz,
  created_at        timestamptz not null default now()
);

create index if not exists cookbook_orders_email_idx on public.cookbook_orders (email);

alter table public.cookbook_orders enable row level security;
-- No policies on purpose: only the service role (server) can read or write.
revoke all on public.cookbook_orders from anon, authenticated;

-- Private bucket for the cookbook PDFs (100 MB per file, PDF only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cookbooks', 'cookbooks', false, 104857600, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Self-check: the bucket must be private and the table must have no policies.
do $$
begin
  if exists (select 1 from storage.buckets where id = 'cookbooks' and public) then
    raise exception '010 stopped: bucket "cookbooks" is public. Nothing was changed.';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'cookbook_orders') then
    raise exception '010 stopped: cookbook_orders has policies; it must be server-only. Nothing was changed.';
  end if;
end $$;

commit;
