// Startup session check — decides, on a cold start, whether a returning user is
// signed in, signed out, or whether we could not find out (connection problem).
//
// WHY THIS EXISTS
// ---------------
// A returning, signed-in user used to see the public landing / sign-in page for
// 15–20 seconds before their account opened. Two things combined:
//   1. The auth listener in App.jsx awaited a Supabase query (loadProfile) from
//      inside the onAuthStateChange callback. Supabase runs that callback while
//      it holds its auth lock, and every Supabase query first asks for the same
//      lock — so the query could not start until the callback returned, and the
//      callback would not return until the query finished. It only got out when
//      loadProfile's three 5 s timeouts expired (~16 s). (Fixed in App.jsx by
//      running the listener's work after the callback returns.)
//   2. While that was stuck, a 10 s "never trap the user" timer gave up and
//      rendered the signed-out landing page without knowing the user was signed
//      out.
//
// The rule now: the sign-in page is shown only once the check CONFIRMS there is
// no session. Until then the app shows a short "opening your account" message;
// if the check cannot complete (offline / timeout) it offers a retry.

// How long the check may take before we call it a connection failure.
export const SESSION_CHECK_TIMEOUT_MS = 8000
// Once the session is confirmed, how long to wait for the profile row before
// opening the account anyway (the profile keeps loading and applies when ready).
export const PROFILE_WAIT_MS = 4000

const SESSION_KEY_RE = /^sb-.+-auth-token$/

// True when a Supabase session is saved on this device. This is a synchronous
// localStorage read, so it can decide the very first frame: no saved session
// means the user is definitely signed out and the public page can render at
// once, with no loading step at all.
export function hasStoredSession(storage = globalThis.localStorage, storageKey = null) {
  try {
    if (!storage) return false
    if (storageKey) return storage.getItem(storageKey) != null
    for (let i = 0; i < storage.length; i++) {
      if (SESSION_KEY_RE.test(storage.key(i) || '')) return true
    }
  } catch {}
  return false
}

const TIMED_OUT = Symbol('timed-out')

// Resolves to exactly one of:
//   { status: 'signed-in', session }   — a valid session was restored
//   { status: 'signed-out' }           — confirmed: no session on this device,
//                                        or the saved one was rejected and removed
//   { status: 'error', reason }        — could not confirm either way
//                                        ('timeout' | 'network' | 'exception')
//
// `auth` is the Supabase auth client (supabase.auth). Never throws.
export async function checkSavedSession(auth, { timeoutMs = SESSION_CHECK_TIMEOUT_MS, storage = globalThis.localStorage } = {}) {
  let timer
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs) })
  const work = (async () => {
    // Restores the saved session; refreshes it over the network if it expired.
    await auth.initialize()
    return auth.getSession()
  })()
  // If the timeout wins, the work keeps running in the background; make sure a
  // late rejection is not reported as an unhandled error.
  work.catch(() => {})

  try {
    const result = await Promise.race([work, timeout])
    if (result === TIMED_OUT) return { status: 'error', reason: 'timeout' }

    const session = result?.data?.session
    if (session?.user) return { status: 'signed-in', session }

    // No session came back. That is only a confirmed sign-out if nothing is
    // saved any more. When the saved session is still on the device, the
    // refresh could not reach the server — a connection problem, not a
    // sign-out (Supabase deletes the saved session itself when the server
    // rejects it).
    if (result?.error && hasStoredSession(storage, auth.storageKey)) {
      return { status: 'error', reason: 'network' }
    }
    return { status: 'signed-out' }
  } catch (e) {
    // initialize()/getSession() threw (e.g. the auth lock could not be taken).
    return hasStoredSession(storage, auth.storageKey)
      ? { status: 'error', reason: 'exception' }
      : { status: 'signed-out' }
  } finally {
    clearTimeout(timer)
  }
}

// Runs async handlers one at a time, in the order they were queued, starting
// AFTER the caller's current call stack has returned. App.jsx uses this for
// Supabase auth events: the onAuthStateChange callback must return immediately
// (Supabase holds its auth lock until it does), so the real work — which makes
// Supabase queries — is queued here instead of awaited inside the callback.
export function createSerialQueue(onError = () => {}) {
  let tail = Promise.resolve()
  return function enqueue(task) {
    tail = tail
      .then(() => new Promise(resolve => setTimeout(resolve, 0)))
      .then(task)
      .catch(onError)
    return tail
  }
}
