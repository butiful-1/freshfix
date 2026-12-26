// Migration 010 in an in-process Postgres (PGlite) with Supabase's roles and a
// stand-in storage.buckets table. No network.
import { describe, it, expect, beforeEach } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SQL = readFileSync(join(root, 'supabase', 'migrations', '010_cookbook_store.sql'), 'utf8')

let db
async function as(role, q, p) {
  await db.exec(`set role ${role}`)
  try { return await db.query(q, p) } finally { await db.exec('reset role') }
}

beforeEach(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table public.profiles (id uuid primary key, plan text not null default 'free');
    insert into public.profiles values ('11111111-1111-4111-8111-111111111111', 'family');
  `)
  await db.exec(SQL)
  await db.exec(SQL)   // safe to run twice
  // Supabase's default grants; RLS + the revoke in 010 must still win.
  await db.exec(`
    grant usage on schema public to anon, authenticated, service_role;
    grant select, insert, update, delete on all tables in schema public to service_role;
    grant select on public.profiles to anon, authenticated;
  `)
})

const row = (o = {}) => ({ id: '22222222-2222-4222-8222-222222222222', email: 'b@example.com', token_hash: 'a'.repeat(64), ...o })
const insert = (o) => db.query(
  `insert into public.cookbook_orders (id, source, email, books, token_hash, stripe_session_id) values ($1, $2, $3, $4, $5, $6)`,
  [o.id, o.source || 'stripe', o.email, o.books || ['comfort-food-made-new'], o.token_hash, o.sid ?? null])

describe('migration 010', () => {
  it('creates a PRIVATE pdf-only bucket', async () => {
    const b = (await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'cookbooks'`)).rows[0]
    expect(b).toEqual({ public: false, file_size_limit: 104857600, allowed_mime_types: ['application/pdf'] })
  })
  it('makes a bucket that was public private again on re-run', async () => {
    await db.exec(`update storage.buckets set public = true where id = 'cookbooks'`)
    await db.exec(SQL)
    expect((await db.query(`select public from storage.buckets where id = 'cookbooks'`)).rows[0].public).toBe(false)
  })
  it('orders are invisible to the public key and to signed-in users', async () => {
    await insert(row())
    await expect(as('anon', 'select * from public.cookbook_orders')).rejects.toThrow(/permission denied/)
    await expect(as('authenticated', 'select * from public.cookbook_orders')).rejects.toThrow(/permission denied/)
    await expect(as('anon', `insert into public.cookbook_orders (id, source, email, books, token_hash) values (gen_random_uuid(), 'manual', 'x@y.co', '{a}', '${'b'.repeat(64)}')`)).rejects.toThrow(/permission denied/)
    expect((await as('service_role', 'select count(*)::int n from public.cookbook_orders')).rows[0].n).toBe(1)
  })
  it('even with table grants added by mistake, RLS returns nothing', async () => {
    await insert(row())
    await db.exec('grant select on public.cookbook_orders to anon')
    expect((await as('anon', 'select * from public.cookbook_orders')).rows).toEqual([])
  })
  it('one order per Stripe checkout; emails stored lower-case; sources limited', async () => {
    await insert(row({ sid: 'cs_test_1' }))
    await expect(insert(row({ id: '33333333-3333-4333-8333-333333333333', token_hash: 'c'.repeat(64), sid: 'cs_test_1' }))).rejects.toThrow(/duplicate key/)
    await expect(insert(row({ id: '44444444-4444-4444-8444-444444444444', token_hash: 'd'.repeat(64), email: 'Upper@Example.com' }))).rejects.toThrow(/check/)
    await expect(insert(row({ id: '55555555-5555-4555-8555-555555555555', token_hash: 'e'.repeat(64), source: 'gift' }))).rejects.toThrow(/check/)
  })
  it('leaves existing tables alone', async () => {
    expect((await db.query('select plan from public.profiles')).rows).toEqual([{ plan: 'family' }])
  })
})
