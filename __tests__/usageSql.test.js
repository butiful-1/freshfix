// The real migration (supabase/migrations/008_server_usage.sql) running in an
// in-process Postgres. Covers the allowance, reservations, failures, retries,
// rate limits, the legacy lane and the counter guard. No network, nothing paid.
import { describe, it, expect, beforeEach } from 'vitest'
import { randomUUID } from 'node:crypto'
import { makeUsageDb } from './helpers/usageDb.js'

const U = '11111111-1111-4111-8111-111111111111'
const V = '22222222-2222-4222-8222-222222222222'
let t
const begin = (o = {}) => {
  const request = o.request || randomUUID()
  return t.rpc('usage_begin', {
    p_request_id: request, p_user_id: 'user' in o ? o.user : U, p_actor: o.actor || `u:${'user' in o ? o.user : U}`,
    p_kind: o.kind || 'transform', p_month_limit: 'limit' in o ? o.limit : 5, p_parent_id: o.parent || null,
  }).then(r => ({ ...r, request }))
}
const finish = (request, ok) => t.rpc('usage_finish', { p_request_id: request, p_success: ok })

beforeEach(async () => { t = await makeUsageDb(); await t.addUser(U); await t.addUser(V) })

describe('monthly allowance', () => {
  it('a free user gets exactly 5 successful transformations, and the app counter follows', async () => {
    for (let i = 1; i <= 5; i++) {
      const r = await begin()
      expect(r.ok).toBe(true)
      expect((await finish(r.request, true)).used).toBe(i)
    }
    const sixth = await begin()
    expect(sixth).toMatchObject({ ok: false, reason: 'limit', used: 5, limit: 5 })
    expect((await t.profile(U)).swaps_used).toBe(5)
  })

  it('paid plans get 50 and 150', async () => {
    await t.db.query(`update public.profiles set swaps_used = 49 where id = $1`, [U])
    expect((await begin({ limit: 50 })).ok).toBe(true)
    await t.db.query(`update public.profiles set swaps_used = 50 where id = $1`, [U])
    expect((await begin({ limit: 50 })).reason).toBe('limit')
    expect((await begin({ limit: 150 })).ok).toBe(true)
  })

  it('carries over what the app had already counted this month', async () => {
    await t.db.query(`update public.profiles set swaps_used = 4 where id = $1`, [U])
    const r = await begin(); expect(r.ok).toBe(true); await finish(r.request, true)
    expect((await begin()).reason).toBe('limit')
  })

  it('requests in flight at the same time cannot overshoot the allowance', async () => {
    await t.db.query(`update public.profiles set swaps_used = 3 where id = $1`, [U])
    const a = await begin(), b = await begin(), c = await begin()   // none finished yet
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, false])
    expect(c.reason).toBe('limit')
    await finish(a.request, true); await finish(b.request, true)
    expect((await t.profile(U)).swaps_used).toBe(5)
  })

  it('a failed recipe does not consume a transformation', async () => {
    await t.db.query(`update public.profiles set swaps_used = 4 where id = $1`, [U])
    const a = await begin()
    expect((await begin()).reason).toBe('limit')             // slot is held while it runs
    expect((await finish(a.request, false)).status).toBe('released')
    expect((await t.profile(U)).swaps_used).toBe(4)
    expect((await begin()).ok).toBe(true)                    // and is free again after the failure
  })

  it('a request that never finishes (crash, platform kill) stops counting after 4 minutes', async () => {
    await t.db.query(`update public.profiles set swaps_used = 4 where id = $1`, [U])
    const a = await begin()
    expect((await begin()).reason).toBe('limit')
    await t.age(a.request, '5 minutes')
    expect((await begin()).ok).toBe(true)
    expect((await t.profile(U)).swaps_used).toBe(4)
  })

  it('finishing twice counts once; a duplicate request id is not reserved twice', async () => {
    const a = await begin()
    await finish(a.request, true)
    expect(await finish(a.request, true)).toMatchObject({ status: 'committed', duplicate: true })
    expect(await finish(a.request, false)).toMatchObject({ status: 'committed', duplicate: true })
    expect((await begin({ request: a.request })).duplicate).toBe(true)
    expect((await t.profile(U)).swaps_used).toBe(1)
    expect((await t.one(`select count(*)::int n from public.usage_events`)).n).toBe(1)
  })

  it('a new month starts at zero without anyone resetting it', async () => {
    await t.db.query(`update public.profiles set swaps_used = 5, swaps_month = '2020-01' where id = $1`, [U])
    const r = await begin(); expect(r.ok).toBe(true)
    expect((await finish(r.request, true)).used).toBe(1)
    expect(await t.profile(U)).toMatchObject({ swaps_used: 1, swaps_month: t.month })
  })

  it('one user reaching the limit does not affect another', async () => {
    await t.db.query(`update public.profiles set swaps_used = 5 where id = $1`, [U])
    expect((await begin()).reason).toBe('limit')
    expect((await begin({ user: V })).ok).toBe(true)
  })
})

describe('repeated-request limits', () => {
  it('stops a 7th transformation inside 10 minutes even on a big plan', async () => {
    for (let i = 0; i < 6; i++) { const r = await begin({ limit: 150 }); expect(r.ok).toBe(true); await finish(r.request, true) }
    expect(await begin({ limit: 150 })).toMatchObject({ ok: false, reason: 'rate', scope: 'burst' })
  })

  it('failed attempts do not count toward the burst limit', async () => {
    for (let i = 0; i < 10; i++) { const r = await begin({ limit: 150 }); expect(r.ok).toBe(true); await finish(r.request, false) }
  })

  it('images: never count as a transformation, three per recipe, with their own limits', async () => {
    const tr = await begin(); await finish(tr.request, true)
    for (let i = 0; i < 3; i++) {
      const im = await begin({ kind: 'image', parent: tr.request }); expect(im.ok).toBe(true); await finish(im.request, true)
    }
    expect(await begin({ kind: 'image', parent: tr.request })).toMatchObject({ ok: false, reason: 'rate', scope: 'per_recipe' })
    expect((await t.profile(U)).swaps_used).toBe(1)             // image retries never charged a recipe
  })

  it('a failed image leaves the retry available', async () => {
    const tr = await begin(); await finish(tr.request, true)
    for (let i = 0; i < 5; i++) { const im = await begin({ kind: 'image', parent: tr.request }); expect(im.ok).toBe(true); await finish(im.request, false) }
  })

  it('an image cannot borrow someone else\'s recipe to dodge the per-recipe cap, and is still burst limited', async () => {
    const tr = await begin({ user: V }); await finish(tr.request, true)
    for (let i = 0; i < 8; i++) { const im = await begin({ kind: 'image', parent: tr.request }); expect(im.ok).toBe(true); await finish(im.request, true) }
    expect((await begin({ kind: 'image', parent: tr.request })).scope).toBe('burst')
  })

  it('suggestions and ingredient re-syncs are limited separately and are not transformations', async () => {
    for (let i = 0; i < 10; i++) { const r = await begin({ kind: 'suggest' }); expect(r.ok).toBe(true); await finish(r.request, true) }
    expect((await begin({ kind: 'suggest' })).reason).toBe('rate')
    expect((await begin({ kind: 'sync' })).ok).toBe(true)
    expect((await begin()).ok).toBe(true)
    expect((await t.profile(U)).swaps_used).toBe(0)
  })
})

describe('legacy lane (app versions that send no sign-in token)', () => {
  const legacy = (ip, kind = 'transform') => begin({ user: null, actor: `ip:${ip}`, kind, limit: null })
  it('is capped per address per day', async () => {
    for (let i = 0; i < 5; i++) { const r = await legacy('a'); expect(r.ok).toBe(true); await finish(r.request, true) }
    expect(await legacy('a')).toMatchObject({ ok: false, reason: 'rate', scope: 'day' })
    expect((await legacy('b')).ok).toBe(true)
  })
  it('is capped across everyone per day, so spreading over addresses does not help', async () => {
    for (let i = 0; i < 60; i++) { const r = await legacy(`ip${i}`); expect(r.ok).toBe(true); await finish(r.request, true) }
    expect(await legacy('fresh')).toMatchObject({ ok: false, reason: 'rate', scope: 'legacy_global' })
    expect((await begin()).ok).toBe(true)                     // signed-in users are unaffected
  })
  it('can be closed without a deploy', async () => {
    await t.db.query(`update public.usage_settings set legacy_lane = false`)
    expect(await legacy('a')).toMatchObject({ ok: false, reason: 'legacy_closed' })
    expect((await begin()).ok).toBe(true)
  })
})

describe('the counter the app displays cannot be lowered by the user', () => {
  const set = (used, month) => t.asUser(U, `update public.profiles set swaps_used = $2, swaps_month = $3 where id = $1`, [U, used, month ?? t.month])
  beforeEach(() => t.db.query(`update public.profiles set swaps_used = 5 where id = $1`, [U]))

  it('resetting to zero in the same month is ignored (no error, so older apps keep working)', async () => {
    await set(0); expect((await t.profile(U)).swaps_used).toBe(5)
    await set(2); expect((await t.profile(U)).swaps_used).toBe(5)
    expect((await begin()).reason).toBe('limit')
  })
  it('claiming an old or far-future month to get a fresh allowance is ignored', async () => {
    await set(0, '2020-01'); expect(await t.profile(U)).toMatchObject({ swaps_used: 5, swaps_month: t.month })
    await set(0, '2999-01'); expect(await t.profile(U)).toMatchObject({ swaps_used: 5, swaps_month: t.month })
  })
  it('installed apps can still count one more and start a new month', async () => {
    await set(6); expect((await t.profile(U)).swaps_used).toBe(6)
    await t.db.query(`update public.profiles set swaps_used = 5, swaps_month = '2020-01' where id = $1`, [U])
    await set(0, t.month); expect(await t.profile(U)).toMatchObject({ swaps_used: 0, swaps_month: t.month })
  })
  it('other profile fields still update, and the plan guard still holds', async () => {
    await expect(t.asUser(U, `update public.profiles set plan = 'family' where id = $1`, [U])).rejects.toThrow(/plan can only be changed/)
    expect((await t.profile(U)).plan).toBe('free')
  })
  it('users cannot call the usage functions or read the ledger directly', async () => {
    const priv = (role, obj, p) => t.one(`select has_${obj}_privilege($1, $2, $3) ok`, [role, p, obj === 'function' ? 'execute' : 'select'])
    for (const role of ['anon', 'authenticated']) {
      expect((await priv(role, 'function', 'public.usage_begin(uuid,uuid,text,text,integer,uuid)')).ok).toBe(false)
      expect((await priv(role, 'function', 'public.usage_finish(uuid,boolean)')).ok).toBe(false)
      expect((await priv(role, 'table', 'public.usage_events')).ok).toBe(false)
      expect((await priv(role, 'table', 'public.usage_settings')).ok).toBe(false)
    }
  })
})
