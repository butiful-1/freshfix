// In-process Postgres (PGlite) with just enough of Supabase's surface to run the
// real migration SQL: auth.users, auth.role(), the profiles table and the roles
// PostgREST uses. No network; nothing here touches the production project.
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const sql = (f) => readFileSync(join(root, 'supabase', 'migrations', f), 'utf8')

export async function makeUsageDb() {
  const db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls; create role authenticator;
    grant anon, authenticated, service_role to authenticator;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.role', true), '') $$;
    create function auth.uid()  returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
    create table public.profiles (
      id uuid references auth.users on delete cascade primary key,
      plan text not null default 'free',
      swaps_used integer not null default 0,
      swaps_month text not null default '',
      entitlement_source text
    );
  `)
  await db.exec(sql('005_fix_plan_guard.sql'))
  await db.exec(`create trigger protect_profile_plan before update on public.profiles for each row execute function public.protect_profile_plan();`)
  await db.exec(sql('008_server_usage.sql'))
  await db.exec(sql('008_server_usage.sql'))          // idempotent: safe to run twice
  await db.exec(`
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant all on all tables in schema public to service_role;
    grant select, update on public.profiles to authenticated;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
  `)
  // PGlite ignores RESET SESSION AUTHORIZATION, so the superuser is restored by name.
  const as = async (role, sub, fn) => {
    await db.exec(`set session authorization authenticator; set role ${role}; select set_config('request.jwt.role', '${role}', false), set_config('request.jwt.sub', '${sub || ''}', false);`)
    try { return await fn() } finally { await db.exec(`reset role; set session authorization postgres; select set_config('request.jwt.role', '', false);`) }
  }
  const one = async (q, p) => (await db.query(q, p)).rows[0]
  return {
    db, one,
    month: (await one(`select to_char(now() at time zone 'utc', 'YYYY-MM') m`)).m,
    async addUser(id, { plan = 'free', used = 0, month = null } = {}) {
      await db.query(`insert into auth.users (id) values ($1)`, [id])
      await db.query(`insert into public.profiles (id, plan, swaps_used, swaps_month) values ($1, $2, $3, coalesce($4, to_char(now() at time zone 'utc', 'YYYY-MM')))`, [id, plan, used, month])
    },
    // What the API server does (service role through PostgREST).
    rpc: (fn, args) => as('service_role', '', async () => {
      const keys = Object.keys(args)
      const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`, keys.map(k => args[k]))
      return r.rows[0].v
    }),
    // What a signed-in app user can do with the anon key + their own session.
    asUser: (id, q, p) => as('authenticated', id, () => db.query(q, p)),
    profile: (id) => one(`select plan, swaps_used, swaps_month from public.profiles where id = $1`, [id]),
    age: (requestId, interval) => db.query(`update public.usage_events set created_at = now() - $2::interval where request_id = $1`, [requestId, interval]),
  }
}
