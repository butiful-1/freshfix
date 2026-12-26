// Migration 009 running in an in-process Postgres (PGlite) on top of the real
// 001 + 004 saved_recipes migrations, with Supabase's roles. No network.
import { describe, it, expect, beforeEach } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sql = (f) => readFileSync(join(root, 'supabase', 'migrations', f), 'utf8')

const OWNER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const SHARED = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const PRIVATE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

let db
async function as(role, sub, q, p) {
  await db.exec(`set session authorization authenticator; set role ${role}; select set_config('request.jwt.role', '${role}', false), set_config('request.jwt.sub', '${sub || ''}', false);`)
  try { return await db.query(q, p) } finally { await db.exec(`reset role; set session authorization postgres; select set_config('request.jwt.role', '', false);`) }
}
const anon = (q, p) => as('anon', '', q, p)
const user = (id, q, p) => as('authenticated', id, q, p)
const service = (q, p) => as('service_role', '', q, p)

async function setup({ apply009 = true } = {}) {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls; create role authenticator;
    grant anon, authenticated, service_role to authenticator;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.role', true), '') $$;
    create function auth.uid()  returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
    create table public.profiles (id uuid primary key, plan text not null default 'free', swaps_used int not null default 0);
  `)
  await db.exec(sql('001_saved_recipes.sql'))
  await db.exec(sql('004_entitlement_and_recipe_privacy.sql').split('-- ── 2.')[1].replace(/^[^\n]*\n/, ''))   // section 2 only (saved recipes)
  if (apply009) { await db.exec(sql('009_recipe_sharing.sql')); await db.exec(sql('009_recipe_sharing.sql')) }   // idempotent
  // Supabase grants table privileges to these roles by default; RLS decides.
  await db.exec(`
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
    ${apply009 ? 'revoke all on public.recipe_shares from anon, authenticated;' : ''}
  `)
  await db.query(`insert into auth.users (id) values ($1), ($2)`, [OWNER, OTHER])
  await db.query(`insert into public.profiles (id, swaps_used) values ($1, 3), ($2, 0)`, [OWNER, OTHER])
  await db.query(`insert into public.saved_recipes (id, user_id, title, recipe_data, is_shared) values ($1, $3, 'Shared', '{"originalRecipe":"private"}', true), ($2, $3, 'Private', '{}', false)`, [SHARED, PRIVATE, OWNER])
}

describe('009 self-check', () => {
  it('stops and changes nothing if an unexpected read policy exists (e.g. added by hand)', async () => {
    await setup({ apply009: false })
    await db.exec(`create policy "dashboard_public" on public.saved_recipes for select using (true)`)
    await expect(db.exec(`begin; ${sql('009_recipe_sharing.sql')}; commit;`)).rejects.toThrow(/dashboard_public/)
    await db.exec('rollback')
    // Rolled back as a whole: the old policy is still there and no table was created.
    expect((await db.query(`select count(*)::int n from pg_policies where tablename = 'saved_recipes' and policyname = 'public_read_shared'`)).rows[0].n).toBe(1)
    expect((await db.query(`select to_regclass('public.recipe_shares') r`)).rows[0].r).toBeNull()
  })

  it('stops if owners would lose access', async () => {
    await setup({ apply009: false })
    await db.exec(`drop policy "owner_all" on public.saved_recipes`)
    await expect(db.exec(`begin; ${sql('009_recipe_sharing.sql')}; commit;`)).rejects.toThrow(/owner_all/)
    await db.exec('rollback')
  })
})

describe('before 009 (the exposure this fixes)', () => {
  it('anyone could list every shared recipe with the public key, owner id and all', async () => {
    await setup({ apply009: false })
    const r = await anon(`select id, user_id, recipe_data from public.saved_recipes`)
    expect(r.rows).toHaveLength(1)
    expect(r.rows[0].user_id).toBe(OWNER)
  })
})

describe('migration 009', () => {
  beforeEach(() => setup())

  it('the public key can no longer read or list any saved recipe, shared or not', async () => {
    expect((await anon(`select id from public.saved_recipes`)).rows).toEqual([])
    expect((await anon(`select id from public.saved_recipes where id = $1`, [SHARED])).rows).toEqual([])
  })

  it('other signed-in users cannot read someone else\'s recipes either', async () => {
    expect((await user(OTHER, `select id from public.saved_recipes`)).rows).toEqual([])
  })

  it('owners keep full access: read, mark shared (installed apps), unshare, delete', async () => {
    expect((await user(OWNER, `select id from public.saved_recipes order by title`)).rows).toHaveLength(2)
    await user(OWNER, `update public.saved_recipes set is_shared = true where id = $1`, [PRIVATE])
    await user(OWNER, `update public.saved_recipes set is_shared = false where id = $1`, [SHARED])
    const rows = (await db.query(`select id, is_shared from public.saved_recipes order by title`)).rows
    expect(rows).toEqual([{ id: PRIVATE, is_shared: true }, { id: SHARED, is_shared: false }])
  })

  it('share links are invisible to the public key and to signed-in users (server only)', async () => {
    await service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{"transformedRecipe":{"name":"x"}}')`, [OWNER])
    await expect(anon(`select * from public.recipe_shares`)).rejects.toThrow(/permission denied/)
    await expect(user(OWNER, `select * from public.recipe_shares`)).rejects.toThrow(/permission denied/)
    await expect(user(OWNER, `insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:2', '{}')`, [OWNER])).rejects.toThrow(/permission denied/)
    expect((await service(`select count(*)::int n from public.recipe_shares`)).rows[0].n).toBe(1)
  })

  it('even if table privileges were granted again by mistake, RLS alone returns nothing', async () => {
    await service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{}')`, [OWNER])
    await db.exec(`grant select, insert, update on public.recipe_shares to anon, authenticated`)
    expect((await anon(`select * from public.recipe_shares`)).rows).toEqual([])
    expect((await user(OWNER, `select * from public.recipe_shares`)).rows).toEqual([])
    await expect(user(OWNER, `insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:9', '{}')`, [OWNER])).rejects.toThrow(/row-level security/)
  })

  it('one active link per recipe; a stopped link stays stopped and a re-share gets a new id', async () => {
    const a = (await service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{}') returning id`, [OWNER])).rows[0].id
    await expect(service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{}')`, [OWNER])).rejects.toThrow(/duplicate key/)
    // Another customer can share their own recipe with the same key.
    await service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{}')`, [OTHER])
    await service(`update public.recipe_shares set revoked_at = now() where id = $1`, [a])
    const b = (await service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{}') returning id`, [OWNER])).rows[0].id
    expect(b).not.toBe(a)
    const old = (await service(`select revoked_at from public.recipe_shares where id = $1`, [a])).rows[0]
    expect(old.revoked_at).not.toBeNull()
  })

  it('deleting the account removes its links (cascade)', async () => {
    await service(`insert into public.recipe_shares (user_id, source_key, recipe) values ($1, 'u:1', '{}')`, [OWNER])
    await db.query(`delete from auth.users where id = $1`, [OWNER])
    expect((await db.query(`select count(*)::int n from public.recipe_shares`)).rows[0].n).toBe(0)
  })

  it('does not touch profiles, plans or usage counters', async () => {
    expect((await db.query(`select id, plan, swaps_used from public.profiles order by id`)).rows)
      .toEqual([{ id: OWNER, plan: 'free', swaps_used: 3 }, { id: OTHER, plan: 'free', swaps_used: 0 }])
  })
})
