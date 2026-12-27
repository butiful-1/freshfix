// Browser side of the website cookbook store (see api/cookbooks/*).
import { apiUrl } from './apiBase'
import { isNativeApp } from './authRedirect'

// Installed apps (iOS Capacitor app, Android TWA) must not sell cookbooks:
// App Store / Google Play require their own billing for in-app digital goods.
export function isInstalledApp() {
  if (typeof window === 'undefined') return false
  try {
    if (isNativeApp()) return true
    if (new URLSearchParams(window.location.search).get('src') === 'twa') return true
    return window.sessionStorage.getItem('twa') === '1'
  } catch { return false }
}

// Which cookbook screen a path shows (null = not a cookbook page).
export function cookbookRoute(pathname = '') {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === '/cookbooks') return { screen: 'cookbooks-index' }
  if (p === '/cookbooks/thank-you') return { screen: 'cookbook-thanks' }
  if (p === '/cookbooks/download') return { screen: 'cookbook-download' }
  if (p === '/cookbooks/find') return { screen: 'cookbook-find' }
  const m = p.match(/^\/cookbooks\/([a-z0-9-]{1,80})$/)
  return m ? { screen: 'cookbook-page', slug: m[1] } : null
}

async function call(path, opts) {
  const res = await fetch(apiUrl(path), opts)
  let body = {}
  try { body = await res.json() } catch {}
  return { status: res.status, ok: res.ok, body }
}

const json = (method, data) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })

export const startCheckout = (book, language) => call('/api/cookbooks/checkout', json('POST', { book, language }))
export const confirmOrder = (sessionId) => call(`/api/cookbooks/confirm?session_id=${encodeURIComponent(sessionId)}`)
export const loadLibrary = (t) => call(`/api/cookbooks/access?t=${encodeURIComponent(t)}`)
export const requestDownload = (t, book) => call('/api/cookbooks/access', json('POST', { t, book }))
export const recoverDownloads = (email) => call('/api/cookbooks/recover', json('POST', { email }))
