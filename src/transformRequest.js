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
  const res = await send(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  }, { fetchImpl })
  const text = await res.text()
  let data = null
  try { data = JSON.parse(text) } catch {}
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
