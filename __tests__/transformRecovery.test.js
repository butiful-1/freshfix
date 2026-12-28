// Lost-recipe recovery (1.2.0): a finished, counted recipe whose answer was
// lost on the way can be fetched again, by its owner only, without a new
// generation and without using another Recipe Upgrade.
import { describe, it, expect, vi } from 'vitest'
import { keepForRecovery, handleRecover, RECOVERY_TTL_HOURS } from '../api/_lib/transformRecovery.js'
import { requestTransform, recoverTransform, newRecoveryId } from '../src/transformRequest.js'

const OWNER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const RID = '33333333-3333-4333-8333-333333333333'
const NOW = Date.parse('2027-01-10T12:00:00Z')

// Minimal fake of the bits of supabase-js this module uses.
function fakeAdmin({ users = { 'tok-owner': OWNER, 'tok-other': OTHER } } = {}) {
  const rows = []
  const calls = { rpc: 0, deletes: 0 }
  const q = (filters = [], op = 'select') => ({
    eq(col, v) { return q([...filters, r => r[col] === v], op) },
    gte(col, v) { return q([...filters, r => r[col] >= v], op) },
    lt(col, v) {
      const f = [...filters, r => r[col] < v]
      if (op === 'delete') { calls.deletes++; for (let i = rows.length - 1; i >= 0; i--) if (f.every(fn => fn(rows[i]))) rows.splice(i, 1); return Promise.resolve({ error: null }) }
      return q(f, op)
    },
    maybeSingle() { const r = rows.find(r => filters.every(fn => fn(r))); return Promise.resolve({ data: r ? { result: r.result, created_at: r.created_at } : null, error: null }) },
  })
  return {
    rows, calls,
    rpc() { calls.rpc++; return Promise.resolve({ data: null, error: null }) },
    auth: { getUser: async (t) => users[t] ? { data: { user: { id: users[t] } }, error: null } : { data: null, error: { status: 401, name: 'AuthApiError' } } },
    from() {
      return {
        upsert(row) { const i = rows.findIndex(r => r.user_id === row.user_id && r.recovery_id === row.recovery_id); if (i >= 0) rows[i] = row; else rows.push(row); return Promise.resolve({ error: null }) },
        select() { return q() },
        delete() { return q([], 'delete') },
      }
    },
  }
}
const mockRes = () => ({ statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v }, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } })
const get = (admin, token, id = RID, now = NOW) => {
  const res = mockRes()
  return handleRecover({ method: 'GET', headers: token ? { authorization: `Bearer ${token}` } : {}, query: { recover: id } }, res, { admin, now }).then(() => res)
}

describe('server: keep a counted recipe, give it back to its owner only', () => {
  it('the owner gets the same recipe back, marked recovered, with no usage call', async () => {
    const admin = fakeAdmin()
    const result = { recipeName: 'GLP-1 Friendly Peach Cobbler', usage: { used: 21, limit: 20 } }
    expect(await keepForRecovery({ userId: OWNER, recoveryId: RID, result, admin, now: NOW })).toBe(true)
    const res = await get(admin, 'tok-owner')
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ recipeName: 'GLP-1 Friendly Peach Cobbler', recovered: true })
    expect(admin.calls.rpc).toBe(0)                       // never touches the usage ledger
    expect(res.headers['Cache-Control']).toBe('no-store')
  })
  it('another account, no sign-in, a bad id, or an expired recipe get nothing', async () => {
    const admin = fakeAdmin()
    await keepForRecovery({ userId: OWNER, recoveryId: RID, result: { recipeName: 'x' }, admin, now: NOW })
    expect((await get(admin, 'tok-other')).statusCode).toBe(404)
    expect((await get(admin, null)).statusCode).toBe(401)
    expect((await get(admin, 'tok-bad')).statusCode).toBe(401)
    expect((await get(admin, 'tok-owner', 'not-a-uuid')).statusCode).toBe(400)
    expect((await get(admin, 'tok-owner', RID, NOW + (RECOVERY_TTL_HOURS + 1) * 3600_000)).statusCode).toBe(404)
  })
  it('old recipes of the same account are cleaned up when a new one is kept', async () => {
    const admin = fakeAdmin()
    await keepForRecovery({ userId: OWNER, recoveryId: RID, result: { a: 1 }, admin, now: NOW - 30 * 3600_000 })
    await keepForRecovery({ userId: OWNER, recoveryId: newRecoveryId(), result: { b: 1 }, admin, now: NOW })
    expect(admin.rows).toHaveLength(1)
  })
  it('does nothing without a signed-in user or a valid id', async () => {
    const admin = fakeAdmin()
    expect(await keepForRecovery({ userId: null, recoveryId: RID, result: {}, admin })).toBe(false)
    expect(await keepForRecovery({ userId: OWNER, recoveryId: 'x', result: {}, admin })).toBe(false)
    expect(admin.rows).toHaveLength(0)
  })
  it('a missing table (migration not yet applied) never breaks a transformation', async () => {
    const admin = { from: () => ({ upsert: async () => ({ error: { code: '42P01', message: 'relation "transform_results" does not exist' } }) }) }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await keepForRecovery({ userId: OWNER, recoveryId: RID, result: {}, admin })).toBe(false)
    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})

describe('app: a lost answer is recovered, never regenerated', () => {
  const ok = (body, status = 200) => ({ ok: status < 400, status, text: async () => body, json: async () => JSON.parse(body) })

  it('a dropped connection is reported as recoverable, not as a failure', async () => {
    const dropped = async () => { throw new TypeError('Failed to fetch') }
    await expect(requestTransform('/api/transform', {}, { send: dropped })).rejects.toMatchObject({ recoverable: true })
    // Stream committed (200 + keep-alive spaces) and then cut off mid-body.
    const cut = async () => ok('      {"recipeName":"Pea')
    await expect(requestTransform('/api/transform', {}, { send: cut })).rejects.toMatchObject({ recoverable: true })
    // A real server error is NOT recoverable.
    const err = async () => ok(JSON.stringify({ error: 'busy', status: 503 }), 503)
    await expect(requestTransform('/api/transform', {}, { send: err })).rejects.not.toHaveProperty('recoverable')
  })
  it('the recovery waits while the server is still finishing, then returns the recipe with GETs only', async () => {
    const seen = []
    let n = 0
    const send = async (url, init) => { seen.push(`${init.method} ${url}`); n++; return n < 3 ? ok('{"error":"Not ready.","code":"not_found"}', 404) : ok('{"recipeName":"Peach","recovered":true}') }
    const data = await recoverTransform('/api/transform', RID, { send, sleep: async () => {}, attempts: 5 })
    expect(data).toEqual({ recipeName: 'Peach', recovered: true })
    expect(seen.every(s => s === `GET /api/transform?recover=${RID}`)).toBe(true)
    expect(seen).toHaveLength(3)
  })
  it('gives up quietly after the last attempt, or at once when signed out', async () => {
    const notFound = async () => ok('{"error":"x"}', 404)
    expect(await recoverTransform('/api/transform', RID, { send: notFound, sleep: async () => {}, attempts: 3 })).toBeNull()
    let calls = 0
    const signedOut = async () => { calls++; return ok('{"error":"x"}', 401) }
    expect(await recoverTransform('/api/transform', RID, { send: signedOut, sleep: async () => {}, attempts: 5 })).toBeNull()
    expect(calls).toBe(1)
  })
  it('recovery ids are random v4 UUIDs', () => {
    const a = newRecoveryId(), b = newRecoveryId()
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(a).not.toBe(b)
  })
})
