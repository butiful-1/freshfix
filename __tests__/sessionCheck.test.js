// Startup session check: a returning user must never be shown the public
// sign-in page unless the check has CONFIRMED they are signed out, and the auth
// listener must never stall startup by waiting on a query from inside the
// Supabase auth lock (the old 15–20 s slow start).
import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { checkSavedSession, createSerialQueue, hasStoredSession } from '../src/sessionCheck.js'
import { I18nProvider, translate } from '../src/i18n/index.jsx'
import SessionCheckScreen from '../src/components/SessionCheckScreen.jsx'

const KEY = 'sb-abcdefghijklmnopqrst-auth-token'

function fakeStorage(initial = {}) {
  const data = { ...initial }
  return {
    get length() { return Object.keys(data).length },
    key: (i) => Object.keys(data)[i] ?? null,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v) },
    removeItem: (k) => { delete data[k] },
  }
}

const session = { user: { id: 'u1', email: 'a@b.co' }, access_token: 't' }

describe('hasStoredSession', () => {
  it('is false on a device with no saved session', () => {
    expect(hasStoredSession(fakeStorage({ old2new_recipe_language: 'es', old2new_agreed: '1' }))).toBe(false)
  })
  it('is true when a Supabase session is saved', () => {
    expect(hasStoredSession(fakeStorage({ [KEY]: '{}' }))).toBe(true)
  })
  it('ignores the PKCE code-verifier key, which is not a session', () => {
    expect(hasStoredSession(fakeStorage({ [`${KEY}-code-verifier`]: 'x' }))).toBe(false)
  })
  it('checks the exact key when the client provides one', () => {
    const storage = fakeStorage({ [KEY]: '{}' })
    expect(hasStoredSession(storage, KEY)).toBe(true)
    expect(hasStoredSession(storage, 'sb-other-auth-token')).toBe(false)
  })
  it('is false (never throws) when storage is unavailable', () => {
    expect(hasStoredSession(null)).toBe(false)
    expect(hasStoredSession({ get length() { throw new Error('blocked') } })).toBe(false)
  })
})

describe('checkSavedSession', () => {
  it('signed-in: a restored session opens the account', async () => {
    const auth = { storageKey: KEY, initialize: vi.fn(async () => ({ error: null })), getSession: vi.fn(async () => ({ data: { session }, error: null })) }
    const r = await checkSavedSession(auth, { storage: fakeStorage({ [KEY]: '{}' }) })
    expect(r).toEqual({ status: 'signed-in', session })
    expect(auth.initialize.mock.invocationCallOrder[0]).toBeLessThan(auth.getSession.mock.invocationCallOrder[0])
  })

  it('signed-out: nothing saved and no session is a confirmed sign-out', async () => {
    const auth = { storageKey: KEY, initialize: async () => ({ error: null }), getSession: async () => ({ data: { session: null }, error: null }) }
    expect(await checkSavedSession(auth, { storage: fakeStorage() })).toEqual({ status: 'signed-out' })
  })

  it('signed-out: the server rejected the saved session and Supabase removed it', async () => {
    const storage = fakeStorage({ [KEY]: '{}' })
    const auth = {
      storageKey: KEY,
      initialize: async () => { storage.removeItem(KEY); return { error: new Error('Invalid Refresh Token') } },
      getSession: async () => ({ data: { session: null }, error: null }),
    }
    expect(await checkSavedSession(auth, { storage })).toEqual({ status: 'signed-out' })
  })

  it('error, NOT signed-out: the refresh could not reach the server and the session is still saved', async () => {
    const auth = { storageKey: KEY, initialize: async () => ({ error: null }), getSession: async () => ({ data: { session: null }, error: new Error('Failed to fetch') }) }
    expect(await checkSavedSession(auth, { storage: fakeStorage({ [KEY]: '{}' }) })).toEqual({ status: 'error', reason: 'network' })
  })

  it('error: a check that hangs ends at the timeout instead of showing the sign-in page', async () => {
    vi.useFakeTimers()
    try {
      const auth = { storageKey: KEY, initialize: () => new Promise(() => {}), getSession: vi.fn() }
      const pending = checkSavedSession(auth, { timeoutMs: 8000, storage: fakeStorage({ [KEY]: '{}' }) })
      await vi.advanceTimersByTimeAsync(7999)
      let settled = false
      pending.then(() => { settled = true })
      await Promise.resolve()
      expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      expect(await pending).toEqual({ status: 'error', reason: 'timeout' })
    } finally { vi.useRealTimers() }
  })

  it('error: an exception with a session still saved offers a retry, never a sign-out', async () => {
    const auth = { storageKey: KEY, initialize: async () => { throw new Error('lock timeout') }, getSession: vi.fn() }
    expect(await checkSavedSession(auth, { storage: fakeStorage({ [KEY]: '{}' }) })).toEqual({ status: 'error', reason: 'exception' })
    expect(await checkSavedSession(auth, { storage: fakeStorage() })).toEqual({ status: 'signed-out' })
  })
})

describe('createSerialQueue', () => {
  it('runs tasks after the caller has returned, one at a time, in order', async () => {
    const log = []
    const enqueue = createSerialQueue()
    enqueue(async () => { log.push('a-start'); await new Promise(r => setTimeout(r, 20)); log.push('a-end') })
    const last = enqueue(async () => { log.push('b') })
    log.push('caller-returned')
    await last
    expect(log).toEqual(['caller-returned', 'a-start', 'a-end', 'b'])
  })

  it('a failing task is reported and does not stop later tasks', async () => {
    const errors = []
    const enqueue = createSerialQueue(e => errors.push(e.message))
    enqueue(async () => { throw new Error('boom') })
    const ran = vi.fn()
    await enqueue(ran)
    expect(errors).toEqual(['boom'])
    expect(ran).toHaveBeenCalledOnce()
  })

  // The regression itself. Supabase emits auth events while holding its lock and
  // awaits the listener; a query made by the listener needs the same lock.
  it('a listener that queues its work does not stall the auth lock (the old 16 s start)', async () => {
    let locked = false
    const waiters = []
    const withLock = async (fn) => {           // exclusive, non re-entrant — like the auth lock
      while (locked) await new Promise(r => waiters.push(r))
      locked = true
      try { return await fn() } finally { locked = false; waiters.splice(0).forEach(r => r()) }
    }
    const query = () => withLock(async () => 'profile')           // loadProfile()
    const emitWhileLocked = (listener) => withLock(() => listener()) // initialize() emitting SIGNED_IN

    // Old shape: awaiting the query inside the listener never finishes.
    const stalled = await Promise.race([
      emitWhileLocked(async () => { await query() }).then(() => 'finished'),
      new Promise(r => setTimeout(() => r('stalled'), 60)),
    ])
    expect(stalled).toBe('stalled')

    // Release the stuck lock from the demonstration above.
    locked = false; waiters.splice(0).forEach(r => r())

    // New shape: the listener returns at once; the queued work then gets the lock.
    const enqueue = createSerialQueue()
    let work
    const emitted = await Promise.race([
      emitWhileLocked(() => { work = enqueue(async () => query()) }).then(() => 'finished'),
      new Promise(r => setTimeout(() => r('stalled'), 60)),
    ])
    expect(emitted).toBe('finished')
    await work
  })
})

describe('SessionCheckScreen', () => {
  const render = (lang, props) => renderToStaticMarkup(
    React.createElement(I18nProvider, { initialLang: lang }, React.createElement(SessionCheckScreen, props)))

  it('shows the loading message in the selected language, with no sign-in controls', () => {
    const en = render('en', {})
    const es = render('es', {})
    expect(en).toContain('Opening your account…')
    expect(es).toContain('Abriendo tu cuenta…')
    for (const html of [en, es]) {
      expect(html).toContain('data-testid="session-check"')
      expect(html).not.toMatch(/Sign In|Create Account|Iniciar sesión|Crear cuenta/)
      expect(html).not.toContain('<button')
    }
  })

  it('offers a retry in the selected language when the connection fails', () => {
    const en = render('en', { failed: true })
    const es = render('es', { failed: true })
    expect(en).toContain('data-testid="session-retry"')
    expect(en).toContain('Try again')
    expect(en).toContain('Check your internet connection and try again.')
    expect(es).toContain('Intentar de nuevo')
    expect(es).toContain('Revisa tu conexión a internet e inténtalo de nuevo.')
  })
})

describe('index.html boot message', () => {
  // The inline script paints the message before the bundle (and its
  // translations) has loaded, so the two strings are written out in index.html.
  it('uses the same wording as the translated loading message', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf-8')
    expect(html).toContain(`'${translate('en', 'common.checkingSession')}'`)
    expect(html).toContain(`'${translate('es', 'common.checkingSession')}'`)
  })
})
