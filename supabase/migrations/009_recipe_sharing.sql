-- 009 — Recipe sharing: public links without exposing private data.
-- Run in Supabase Dashboard → SQL Editor. Safe to run more than once.
--
-- 1) Shared recipes are no longer readable straight from the database with the
--    public (anon) key. Until now anyone could list every shared recipe and
--    read the whole row: owner user_id, the text the customer typed, dietary
--    restrictions, health goals, image prompt and usage id. Public pages now go
--    through /api/public-recipe, which looks up ONE recipe by its link id and
--    returns only display fields (src/publicRecipe.js).
--
--    Owners keep full access to their own rows (policy "owner_all" from 001),
--    so saving, loading, deleting and the existing "mark as shared" call in
--    installed app versions keep working.
--
-- 2) recipe_shares holds links for recipes shared straight from the results
--    screen, saved or not. Each row stores an already-sanitized copy of the
--    recipe, never the private fields. It is reachable only by the server
--    (service role): RLS is on and no policy grants anon/authenticated access.
--    One ACTIVE row per (user, source_key), so sharing the same recipe again
--    reuses its link. revoked_at set = link disabled for good (a later share
--    gets a new id); the customer's saved recipe is never touched.
--
-- Existing links (/recipe/<saved_recipes.id> with is_shared = true) keep
-- working: the server reads saved_recipes with the service role.

begin;   -- all or nothing

-- ── 1. Remove public table reads of shared recipes ─────────────────────────
drop policy if exists "public_read_shared" on public.saved_recipes;
drop policy if exists "public_read" on public.saved_recipes;

-- Self-check (the whole script rolls back if this fails): owners must keep
-- access, and NO other policy may still let anyone read saved recipes — e.g. a
-- policy added by hand in the dashboard under another name.
do $$
declare extra text;
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'saved_recipes' and policyname = 'owner_all') then
    raise exception '009 stopped: policy "owner_all" on saved_recipes is missing; owners would lose access. Nothing was changed.';
  end if;
  select string_agg(policyname, ', ') into extra from pg_policies
   where schemaname = 'public' and tablename = 'saved_recipes'
     and policyname <> 'owner_all' and cmd in ('SELECT', 'ALL');
  if extra is not null then
    raise exception '009 stopped: other read policies on saved_recipes still exist (%). Review them first. Nothing was changed.', extra;
  end if;
end $$;

-- ── 2. Share links ─────────────────────────────────────────────────────────
create table if not exists public.recipe_shares (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users on delete cascade,
  source_key  text not null check (char_length(source_key) between 1 and 200),
  recipe      jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  revoked_at  timestamptz
);

create index if not exists recipe_shares_user_idx on public.recipe_shares (user_id, created_at desc);
-- At most one ACTIVE link per recipe. A stopped link stays stopped: sharing the
-- recipe again creates a new link id, so the old one never comes back to life.
create unique index if not exists recipe_shares_active_key
  on public.recipe_shares (user_id, source_key) where revoked_at is null;

alter table public.recipe_shares enable row level security;
-- No policies on purpose: only the service role (which bypasses RLS) can read
-- or write. Belt and braces in case default privileges grant table access:
revoke all on public.recipe_shares from anon, authenticated;

commit;
