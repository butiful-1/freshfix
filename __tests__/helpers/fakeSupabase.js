// Minimal in-memory stand-in for the supabase-js admin client: enough of the
// query builder for api/share.js. Records which tables were touched so tests
// can prove sharing never reads or writes usage, profiles or plans.
import { randomUUID } from 'node:crypto'

export function fakeAdmin({ users = {}, tables = {}, missing = [] } = {}) {
  const db = { recipe_shares: [], saved_recipes: [], profiles: [], usage_events: [], ...tables }
  const touched = []
  const calls = []

  function builder(table) {
    let op = 'select', payload = null, filters = [], countHead = false, single = null
    const api = {
      select(_cols, opts) { if (op === 'select') op = 'select'; if (opts?.head) countHead = true; return api },
      insert(obj) { op = 'insert'; payload = obj; return api },
      update(obj) { op = 'update'; payload = obj; return api },
      delete() { op = 'delete'; return api },
      eq(c, v) { filters.push(r => r[c] === v); return api },
      is(c, v) { filters.push(r => (r[c] ?? null) === v); return api },
      order() { return api }, limit() { return api },
      maybeSingle() { single = 'maybe'; return run() },
      single() { single = 'one'; return run() },
      then(res, rej) { return run().then(res, rej) },
    }
    async function run() {
      touched.push(table); calls.push({ table, op, payload })
      if (missing.includes(table)) return { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${table}'` } }
      const rows = db[table]
      const match = (r) => filters.every(f => f(r))
      if (op === 'insert') {
        const dup = rows.find(r => r.user_id === payload.user_id && r.source_key === payload.source_key && r.revoked_at == null)
        if (table === 'recipe_shares' && dup) return { data: null, error: { code: '23505', message: 'duplicate key' } }
        const row = { id: randomUUID(), revoked_at: null, created_at: new Date().toISOString(), ...payload }
        rows.push(row)
        return { data: single ? { id: row.id } : [row], error: null }
      }
      if (op === 'update') { const hit = rows.filter(match); hit.forEach(r => Object.assign(r, payload)); return { data: null, error: null, count: hit.length } }
      if (op === 'delete') { db[table] = rows.filter(r => !match(r)); return { data: null, error: null } }
      const hit = rows.filter(match)
      if (countHead) return { data: null, count: hit.length, error: null }
      if (single === 'maybe') return { data: hit[0] || null, error: null }
      if (single === 'one') return hit[0] ? { data: hit[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'no rows' } }
      return { data: hit, error: null }
    }
    return api
  }

  return {
    db, touched, calls,
    from: (t) => builder(t),
    rpc: async (fn) => { touched.push(`rpc:${fn}`); return { data: null, error: null } },
    auth: {
      getUser: async (token) => users[token]
        ? { data: { user: users[token] }, error: null }
        : { data: { user: null }, error: { status: 401, name: 'AuthApiError', message: 'invalid' } },
    },
  }
}

export function mockRes() {
  return {
    statusCode: null, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    status(c) { this.statusCode = c; return this },
    json(b) { this.body = b; return this },
    end() { return this },
  }
}

export const req = (method, { token, body, query, headers = {} } = {}) => ({
  method, body, query: query || {},
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}`, ...headers },
})
