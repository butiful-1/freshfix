// Sign-in token for our own API. The server decides who is asking — and what
// their plan allows — from this token, so every request that can cost money
// carries it (transform, image, suggestions, re-sync, checkout).
import { supabase } from './supabase'

const withTimeout = (promise, ms, fallback) =>
  Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(fallback), ms))])

// Current access token, or null. Never hangs: on some Android WebViews
// getSession() can stall, so it is raced against a short timeout.
export async function accessToken({ timeoutMs = 4000, client = supabase } = {}) {
  try {
    const res = await withTimeout(client.auth.getSession(), timeoutMs, null)
    return res?.data?.session?.access_token || null
  } catch {
    return null
  }
}

// A fresh token after the server said the old one expired, or null.
export async function refreshedToken({ timeoutMs = 8000, client = supabase } = {}) {
  try {
    const res = await withTimeout(client.auth.refreshSession(), timeoutMs, null)
    return res?.data?.session?.access_token || null
  } catch {
    return null
  }
}

export function withAuth(headers, token) {
  return token ? { ...headers, Authorization: `Bearer ${token}` } : { ...headers }
}

// fetch() to our API with the sign-in token. If the server answers 401 the
// session is refreshed once and the request repeated. A 401 is always sent
// before any paid work starts, so repeating it can never cause a second charge.
export async function apiFetch(url, init = {}, { fetchImpl = fetch, getToken = accessToken, refresh = refreshedToken } = {}) {
  const send = (token) => fetchImpl(url, { ...init, headers: withAuth(init.headers || {}, token) })
  const token = await getToken()
  let res = await send(token)
  if (res.status === 401) {
    const fresh = await refresh()
    if (fresh && fresh !== token) res = await send(fresh)
  }
  return res
}
