// Server-side gate for every consumer route that can cost money
// (/api/transform, /api/generate-image, /api/suggest, /api/sync-recipe).
//
//   const gate = await guardUsage(req, 'transform')
//   if (!gate.ok) return res.status(gate.status).json(gate.body)
//   ... call the provider ...
//   const usage = await gate.finish(delivered)   // true = count it, false = release it
//
// Who is asking is decided by the Supabase session token the app sends
// (Authorization: Bearer …). The monthly allowance and the repeated-request
// limits are enforced in the database (supabase/migrations/008_server_usage.sql)
// by reserving before the provider is called and committing or releasing after.
//
// Requests WITHOUT a token come from app versions released before this change.
// They are not trusted as any particular user: they go through the hard-capped
// legacy lane (per address and across everyone, per day), which is closed with
// one database update once the updated apps are out. A request WITH a token
// that is not valid is refused — it never falls back to the legacy lane.
//
// The agent API (/api/agent/*) does not use this file; it keeps its own x402
// payment rules.
import { createClient } from '@supabase/supabase-js'
import { createHash, randomUUID } from 'crypto'
import { rateLimit, clientIp } from './rateLimit.js'

// Allowances live in src/planLimits.js (shared with the app). The owner's raised
// allowance is keyed by user id there, so it survives an email change.
import { PLAN_LIMITS, monthlyLimitFor } from '../../src/planLimits.js'
export { PLAN_LIMITS, monthlyLimitFor }

// Purchase commitments made before the 2027 pricing change: members who bought
// a paid plan with a larger allowance keep it while that paid plan stays active.
// LEGACY_MONTHLY_LIMITS is a server-only JSON map {"<user id>": <limit>}; it
// never applies to a free account (a lapsed subscription falls back to Free).
export function legacyLimitFor(plan, user, env = process.env) {
  if (!user?.id || !plan || plan === 'free') return null
  let map
  try { map = JSON.parse(env.LEGACY_MONTHLY_LIMITS || '{}') } catch { return null }
  const n = Number(map?.[user.id])
  return Number.isInteger(n) && n > 0 && n <= 1000 ? n : null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const isUuid = (v) => typeof v === 'string' && UUID.test(v)

export function bearerToken(req) {
  const h = req.headers?.authorization || req.headers?.Authorization || ''
  const m = /^Bearer\s+(\S+)$/i.exec(typeof h === 'string' ? h : '')
  return m ? m[1] : null
}

export function adminClient(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

// Resolves the signed-in user behind a request.
//   { user }                       — valid session
//   { user: null, anonymous: true } — no token sent
//   { error: { status, body } }     — token sent but not valid, or auth unavailable
export async function identify(req, admin = adminClient()) {
  const token = bearerToken(req)
  if (!token) return { user: null, anonymous: true }
  if (!admin) return { error: deny(503, 'not_configured', 'This service is temporarily unavailable. Please try again shortly.') }
  let data, error
  try { ({ data, error } = await admin.auth.getUser(token)) } catch (e) { error = e }
  if (error || !data?.user) {
    // A network failure must not look like "signed out" — only a definite answer does.
    if (error && !error.status && error.name !== 'AuthApiError' && error.name !== 'AuthSessionMissingError') {
      console.error('[usage] auth lookup failed:', error.message)
      return { error: deny(503, 'auth_unavailable', 'We could not confirm your sign-in just now. Please try again.') }
    }
    return { error: deny(401, 'auth_required', 'Your session has expired. Please sign in again.') }
  }
  return { user: data.user }
}

function deny(status, code, error, extra = {}) {
  return { status, body: { error, code, ...extra } }
}

const DENIALS = {
  limit: (r) => deny(403, 'limit_reached', 'You have used all of this month’s transformations on your plan.', { used: r.used, limit: r.limit }),
  rate: () => deny(429, 'rate_limited', 'Too many requests in a short time. Please wait a few minutes and try again.'),
  legacy_closed: () => deny(401, 'auth_required', 'Please update the app or sign in again to continue.'),
}

function ledgerMissing(error) {
  const msg = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`
  return error?.code === 'PGRST202' || error?.code === '42883' || (/usage_(begin|finish)/.test(msg) && /could not find|does not exist/i.test(msg))
}

// In-memory limits used only until migration 008 is installed (see fallback below).
const FALLBACK_BURST = { transform: 6, image: 8, suggest: 10, sync: 15 }
let warnedMissing = false

export async function guardUsage(req, kind, { parentId = null, env = process.env } = {}) {
  const admin = adminClient(env)
  if (!admin) return { ok: false, ...deny(503, 'not_configured', 'This service is temporarily unavailable. Please try again shortly.') }

  const who = await identify(req, admin)
  if (who.error) return { ok: false, ...who.error }
  const user = who.user
  const actor = user
    ? `u:${user.id}`
    : `ip:${createHash('sha256').update(`${clientIp(req)}|${env.SUPABASE_SERVICE_ROLE_KEY}`).digest('hex').slice(0, 32)}`

  let limit = null
  let profile = null
  if (user && kind === 'transform') {
    const { data, error } = await admin.from('profiles').select('plan, swaps_used, swaps_month').eq('id', user.id).maybeSingle()
    if (error) {
      console.error('[usage] profile lookup failed:', error.message)
      return { ok: false, ...deny(503, 'usage_unavailable', 'We could not check your plan just now. Please try again.') }
    }
    profile = data
    limit = legacyLimitFor(data?.plan, user, env) ?? monthlyLimitFor(data?.plan, user)
  }

  const requestId = randomUUID()
  const { data, error } = await admin.rpc('usage_begin', {
    p_request_id: requestId,
    p_user_id: user ? user.id : null,
    p_actor: actor,
    p_kind: kind,
    p_month_limit: limit,
    p_parent_id: isUuid(parentId) ? parentId : null,
  })

  if (error) {
    if (ledgerMissing(error)) return fallbackGate({ admin, user, actor, kind, limit, profile, requestId })
    console.error('[usage] reserve failed:', error.message)
    return { ok: false, ...deny(503, 'usage_unavailable', 'We could not start that just now. Please try again.') }
  }
  if (!data?.ok) {
    const make = DENIALS[data?.reason] || DENIALS.rate
    return { ok: false, reason: data?.reason, ...make(data || {}) }
  }

  let finished = false
  return {
    ok: true, user, requestId, lane: user ? 'user' : 'legacy',
    // success = the result was produced AND delivered. Returns the usage the app
    // should display ({ id, used, limit, month }) or null when nothing is counted.
    async finish(success) {
      if (finished) return null
      finished = true
      try {
        const r = await admin.rpc('usage_finish', { p_request_id: requestId, p_success: !!success })
        if (r.error) { console.error('[usage] finish failed:', r.error.message); return null }
        if (kind !== 'transform' || !user) return null
        const used = success ? (r.data?.used ?? (data.used ?? 0) + 1) : (data.used ?? 0)
        return { id: requestId, used, limit, month: data.month }
      } catch (e) {
        console.error('[usage] finish threw:', e.message)
        return null
      }
    },
  }
}

// Before migration 008 exists in the project the database functions are
// missing. Rather than refuse every request, the routes run with per-instance
// limits and a non-atomic allowance check for signed-in users, and the server
// (not the browser) counts successful transformations. This path disappears
// by itself the moment the migration is applied; any OTHER database error
// fails closed above.
function fallbackGate({ admin, user, actor, kind, limit, profile, requestId }) {
  if (!warnedMissing) { warnedMissing = true; console.error('[usage] migration 008 is not installed — using temporary in-memory limits') }
  if (!rateLimit(`${kind}:${actor}`, FALLBACK_BURST[kind] || 6, 10 * 60_000)) {
    return { ok: false, reason: 'rate', ...DENIALS.rate() }
  }
  const month = new Date().toISOString().slice(0, 7)
  const used = profile && profile.swaps_month === month ? (profile.swaps_used || 0) : 0
  if (user && kind === 'transform' && limit != null && used >= limit) {
    return { ok: false, reason: 'limit', ...DENIALS.limit({ used, limit }) }
  }
  let finished = false
  return {
    ok: true, user, requestId, lane: user ? 'user' : 'legacy', fallback: true,
    async finish(success) {
      if (finished) return null
      finished = true
      if (kind !== 'transform' || !user) return null
      if (!success) return { id: requestId, used, limit, month }
      try {
        const { error } = await admin.from('profiles').update({ swaps_used: used + 1, swaps_month: month }).eq('id', user.id)
        if (error) console.error('[usage] fallback count failed:', error.message)
      } catch (e) { console.error('[usage] fallback count threw:', e.message) }
      return { id: requestId, used: used + 1, limit, month }
    },
  }
}

// CORS for the consumer routes: same list everywhere, and Authorization allowed.
const ALLOWED_ORIGINS = [
  'capacitor://localhost', // iOS app (Capacitor WebView origin)
  'https://old2new.app',
  'https://www.old2new.app',
  'https://freshfix.app',
  'https://www.freshfix.app',
  'https://freshfix-app.vercel.app',
  'http://localhost:5174',
  'http://localhost:5173',
  'http://localhost:4173',
]
export function applyCors(req, res, methods = 'POST, OPTIONS') {
  const origin = req.headers?.origin
  if (ALLOWED_ORIGINS.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Access-Control-Allow-Methods', methods)
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Vary', 'Origin')
}
