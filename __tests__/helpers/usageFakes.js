// Test doubles for the usage gate (api/_lib/usage.js) and its database.
import { vi } from 'vitest'

// For tests that are about something else (timeouts, language, allergy checks):
// the gate lets the request through and records nothing.
//   vi.doMock('../api/_lib/usage.js', openGate)
export const openGate = async () => {
  const actual = await vi.importActual('../../api/_lib/usage.js')
  return { ...actual, guardUsage: async () => ({ ok: true, lane: 'user', requestId: 'test', finish: async () => null }) }
}

// A small in-memory stand-in for Supabase as the server uses it: auth.getUser,
// profiles select/update, and the two usage functions with the same rules as
// migration 008 (allowance, reservations, release). Used to drive the real
// route handlers end to end without a network.
export function fakeSupabase({ users = {}, profiles = {}, ledgerInstalled = true, month = new Date().toISOString().slice(0, 7) } = {}) {
  const state = { users, profiles, events: new Map(), legacyLane: true, rpcError: null, calls: [], month }
  const live = (e) => e.status !== 'released'
  const rpc = async (fn, a) => {
    state.calls.push([fn, a])
    if (state.rpcError) return { data: null, error: state.rpcError }
    if (!ledgerInstalled) return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${fn} in the schema cache` } }
    if (fn === 'usage_begin') {
      if (state.events.has(a.p_request_id)) return { data: { ok: true, duplicate: true, month }, error: null }
      if (!a.p_user_id && !state.legacyLane) return { data: { ok: false, reason: 'legacy_closed', month }, error: null }
      const mine = [...state.events.values()].filter(e => e.actor === a.p_actor && e.kind === a.p_kind && live(e))
      const burst = a.p_user_id ? ({ transform: 6, image: 8, suggest: 10, sync: 15 })[a.p_kind] : ({ transform: 5, image: 8, suggest: 8, sync: 10 })[a.p_kind]
      if (mine.length >= burst) return { data: { ok: false, reason: 'rate', month }, error: null }
      let used = 0
      if (a.p_kind === 'transform' && a.p_user_id) {
        const p = state.profiles[a.p_user_id]
        used = p && p.swaps_month === month ? p.swaps_used : 0
        const reserved = mine.filter(e => e.status === 'reserved').length
        if (a.p_month_limit != null && used + reserved >= a.p_month_limit) return { data: { ok: false, reason: 'limit', used, limit: a.p_month_limit, month }, error: null }
      }
      state.events.set(a.p_request_id, { actor: a.p_actor, user: a.p_user_id, kind: a.p_kind, status: 'reserved', parent: a.p_parent_id })
      return { data: { ok: true, used, limit: a.p_month_limit, month }, error: null }
    }
    if (fn === 'usage_finish') {
      const e = state.events.get(a.p_request_id)
      if (!e) return { data: { status: 'missing' }, error: null }
      if (e.status !== 'reserved') return { data: { status: e.status, duplicate: true }, error: null }
      e.status = a.p_success ? 'committed' : 'released'
      let used = null
      if (a.p_success && e.kind === 'transform' && e.user) {
        const p = state.profiles[e.user]
        if (p) { p.swaps_used = p.swaps_month === month ? p.swaps_used + 1 : 1; p.swaps_month = month; used = p.swaps_used }
      }
      return { data: { status: e.status, used }, error: null }
    }
    return { data: null, error: { message: 'unknown function' } }
  }
  const client = {
    rpc,
    auth: {
      getUser: async (token) => {
        const user = state.users[token]
        return user ? { data: { user }, error: null } : { data: { user: null }, error: { name: 'AuthApiError', status: 403, message: 'invalid JWT' } }
      },
      admin: {
        listUsers: async ({ page = 1, perPage = 50 } = {}) => {
          const all = Object.values(state.users)
          return { data: { users: all.slice((page - 1) * perPage, page * perPage) }, error: null }
        },
      },
    },
    from: (table) => {
      const rows = table === 'profiles' ? state.profiles : (state[table] ||= {})
      return {
        select: () => ({
          eq: (col, id) => ({
            maybeSingle: async () => ({ data: table === 'profiles' ? (rows[id] ? { ...rows[id] } : null) : null, error: null }),
            then: (ok) => ok({ data: (state.rows?.[table] || []).filter(r => r[col] === id), error: null }),   // apple/google subscription rows
          }),
        }),
        update: (patch) => ({
          eq: async (col, id) => { if (rows[id]) Object.assign(rows[id], patch); (state.writes ||= []).push([table, id, patch]); return { error: null } },
        }),
      }
    },
  }
  return { client, state, committed: (kind) => [...state.events.values()].filter(e => e.kind === kind && e.status === 'committed').length,
    released: (kind) => [...state.events.values()].filter(e => e.kind === kind && e.status === 'released').length }
}

export function mockRes() {
  const r = { statusCode: 200, headers: {}, body: null, chunks: [], ended: false, headersSent: false, listeners: {} }
  r.setHeader = (k, v) => { r.headers[k] = v }
  r.flushHeaders = () => { r.headersSent = true }
  r.write = (c) => { r.headersSent = true; r.chunks.push(String(c)); return true }
  r.status = (c) => { r.statusCode = c; return r }
  r.json = (b) => { r.body = b; r.headersSent = true; r.ended = true; r.listeners.close?.(); return r }
  r.end = (c) => { if (c) { try { r.body = JSON.parse(c) } catch { r.body = c } } r.ended = true; r.listeners.close?.(); return r }
  r.on = (ev, fn) => { r.listeners[ev] = fn }
  return r
}
