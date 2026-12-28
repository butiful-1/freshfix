// Recipe transformation request. Generation can legitimately take 60+ seconds
// (long Spanish recipes + safety checks), so:
//  - the wait is TRANSFORM_TIMEOUT_MS (server limit is 120 s), and
//  - the server may stream whitespace keep-alives and, once it has started
//    streaming, report failures as {"error", "status"} inside a 200 response.
import { apiFetch } from './apiAuth.js'

export const TRANSFORM_TIMEOUT_MS = 115000
// How long the overlay waits before it offers "Try again". Tapping it starts a SECOND
// (paid) generation, so it must not appear while a healthy request is still running.
export const TRY_AGAIN_AFTER_MS = 100000

// `send` defaults to apiFetch, which adds the sign-in token the server uses to
// check the plan and count the transformation (the app no longer counts itself).
export async function requestTransform(url, payload, { fetchImpl = fetch, signal, send = apiFetch } = {}) {
  let res, text
  try {
    res = await send(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    }, { fetchImpl })
    text = await res.text()
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    // The connection broke (Wi-Fi/cell change, tunnel, app backgrounded). The
    // server may still finish and count the recipe: let the caller recover it.
    const err = new Error('connection lost')
    err.recoverable = true
    throw err
  }
  let data = null
  try { data = JSON.parse(text) } catch {}
  // A 200 whose body was cut off mid-stream is also a lost answer, not a failure.
  // (Only keep-alive spaces, or half a JSON body: the server never sends that on purpose.)
  if (res.ok && !data) {
    const err = new Error('connection lost')
    err.recoverable = true
    throw err
  }
  if (!res.ok || !data || data.error) {
    const err = new Error((data && data.error) || 'transform request failed')
    err.status = (data && data.status) || res.status
    err.fromServer = !!(data && data.error)
    err.code = (data && data.code) || null
    err.usage = data && data.limit != null ? { used: data.used, limit: data.limit } : null
    throw err
  }
  return data
}

// One random id per tap of "Transform" (see api/_lib/transformRecovery.js).
export function newRecoveryId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const b = new Uint8Array(16)
  globalThis.crypto.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// After a lost answer, asks the server for the finished recipe. The server may
// still be generating, so it waits and asks again. Never starts a new
// generation and never uses a Recipe Upgrade. Returns the recipe, or null.
export const RECOVER_ATTEMPTS = 14
export const RECOVER_EVERY_MS = 5000
export async function recoverTransform(url, recoveryId, {
  fetchImpl = fetch, signal, send = apiFetch, attempts = RECOVER_ATTEMPTS, everyMs = RECOVER_EVERY_MS,
  sleep = (ms) => new Promise(r => setTimeout(r, ms)),
} = {}) {
  for (let i = 0; i < attempts; i++) {
    if (signal?.aborted) return null
    if (i > 0) await sleep(everyMs)
    try {
      const res = await send(`${url}?recover=${encodeURIComponent(recoveryId)}`, { method: 'GET', signal }, { fetchImpl })
      if (res.status === 200) {
        const data = await res.json().catch(() => null)
        if (data && !data.error) return data
      }
      // 404 = not finished yet (or it was not counted). 401/400 = no point asking again.
      if (res.status === 401 || res.status === 400) return null
    } catch (e) {
      if (e?.name === 'AbortError') return null
      // Still offline: keep waiting.
    }
  }
  return null
}
