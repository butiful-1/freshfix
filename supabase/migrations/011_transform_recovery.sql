-- 011: lost-recipe recovery (release 1.2.0)
--
-- When a customer's connection drops after the server finished (and counted) a
-- transformation, the app asks for the same recipe back instead of starting a
-- new one. Each counted recipe is kept here for 24 hours, keyed by the account
-- and a random id the app sends with that one tap of "Transform".
--
-- Only the server (service role) reads or writes this table. RLS is on with no
-- policies, so no customer session can see any row, including their own.
-- Older rows are deleted by the server per account; nothing here is permanent.

create table if not exists public.transform_results (
  user_id     uuid not null references auth.users(id) on delete cascade,
  recovery_id uuid not null,
  result      jsonb not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, recovery_id)
);

create index if not exists transform_results_created_idx on public.transform_results (created_at);

alter table public.transform_results enable row level security;
revoke all on public.transform_results from anon, authenticated;
