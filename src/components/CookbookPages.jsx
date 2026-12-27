// Website cookbook store pages: /cookbooks, /cookbooks/<slug>,
// /cookbooks/thank-you, /cookbooks/download, /cookbooks/find.
// Public, no sign-in. Website only: in the installed apps the Buy button is
// replaced by a plain note (App Store / Google Play billing rules).
import { useEffect, useState } from 'react'
import { PublicHeader, PublicFooter } from './shared/PublicPageChrome.jsx'
import useDocumentHead from '../seo/useDocumentHead.js'
import {
  COOKBOOKS_META, cookbookMeta, cookbookProductJsonLd, cookbooksItemListJsonLd,
} from '../seo/seoHelpers.js'
import { VISIBLE_COOKBOOKS, getCookbook, coverUrl, sampleUrl, formatPrice } from '../data/cookbooks.js'
import { isInstalledApp, startCheckout, confirmOrder, loadLibrary, requestDownload, recoverDownloads } from '../cookbookClient.js'
import { useI18n } from '../i18n/index.jsx'

const NO_HEAD = { title: 'Old2New Cookbooks', description: COOKBOOKS_META.description, canonical: COOKBOOKS_META.canonical, image: COOKBOOKS_META.image }

function Shell({ onSignUp, onLogin, children }) {
  return (
    <div className="cb-page">
      <PublicHeader onSignUp={onSignUp} onLogin={onLogin} />
      <main className="cb-main">{children}</main>
      <PublicFooter />
    </div>
  )
}

function Badges() {
  const { t } = useI18n()
  return (
    <ul className="cb-badges">
      <li>⚡ {t('cookbooks.index.badge1')}</li>
      <li>🔓 {t('cookbooks.index.badge2')}</li>
      <li>📸 {t('cookbooks.index.badge3')}</li>
    </ul>
  )
}

// ── /cookbooks ───────────────────────────────────────────────────────────────
export function CookbooksIndex({ onSignUp, onLogin }) {
  const { t } = useI18n()
  useDocumentHead({ ...COOKBOOKS_META, jsonLd: [cookbooksItemListJsonLd(VISIBLE_COOKBOOKS)] })
  return (
    <Shell onSignUp={onSignUp} onLogin={onLogin}>
      <section className="cb-hero">
        <p className="cb-eyebrow">🌿 {t('cookbooks.index.eyebrow')}</p>
        <h1 className="cb-h1">{t('cookbooks.index.title')}</h1>
        <p className="cb-lead">{t('cookbooks.index.lead')}</p>
        <Badges />
      </section>

      <section className="cb-grid" aria-label={t('cookbooks.nav')}>
        {VISIBLE_COOKBOOKS.map(b => (
          <a key={b.slug} href={`/cookbooks/${b.slug}`} className="cb-card" data-testid={`cookbook-card-${b.slug}`}>
            <div className="cb-card-cover"><img src={coverUrl(b)} alt={`${b.title} cookbook cover`} width="720" height="900" loading="lazy" /></div>
            <div className="cb-card-body">
              <h2 className="cb-card-title">{b.title}</h2>
              <p className="cb-card-meta">{t('cookbooks.index.recipes')}</p>
              <div className="cb-card-foot">
                <span className="cb-price">{formatPrice(b.priceCents)}</span>
                <span className="cb-card-cta">{t('cookbooks.index.view')} →</span>
              </div>
            </div>
          </a>
        ))}
      </section>

      <section className="cb-split">
        <div className="cb-panel">
          <h2 className="cb-h3">{t('cookbooks.index.findTitle')}</h2>
          <p>{t('cookbooks.index.findBody')}</p>
          <a className="cb-btn cb-btn-ghost" href="/cookbooks/find">{t('cookbooks.index.findCta')}</a>
        </div>
        <div className="cb-panel cb-panel-green">
          <h2 className="cb-h3">{t('cookbooks.index.appTitle')}</h2>
          <p>{t('cookbooks.index.appBody')}</p>
          <a className="cb-btn cb-btn-ghost" href="/">{t('cookbooks.index.appCta')}</a>
        </div>
      </section>
    </Shell>
  )
}

// ── /cookbooks/<slug> ────────────────────────────────────────────────────────
export function BuyButton({ book, testId = 'cookbook-buy' }) {
  const { t, lang } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [inApp, setInApp] = useState(false)
  useEffect(() => { setInApp(isInstalledApp()) }, [])

  if (inApp) return <p className="cb-note" data-testid="cookbook-in-app">{t('cookbooks.book.inApp')}</p>

  const buy = async () => {
    setBusy(true); setError('')
    try {
      const r = await startCheckout(book.slug, lang)
      if (r.ok && r.body.url) { window.location.assign(r.body.url); return }
      setError(r.status === 429 ? t('cookbooks.err.tooMany') : r.status === 503 ? t('cookbooks.err.unavailable') : t('cookbooks.book.error'))
    } catch { setError(t('cookbooks.book.error')) }
    setBusy(false)
  }
  return (
    <div className="cb-buy">
      <button type="button" className="cb-btn cb-btn-primary" onClick={buy} disabled={busy} data-testid={testId}>
        {busy ? t('cookbooks.book.buying') : t('cookbooks.book.buy', { price: formatPrice(book.priceCents) })}
      </button>
      {error && <p className="cb-error" role="alert">{error}</p>}
      <p className="cb-fine">🔒 {t('cookbooks.book.secure')}</p>
    </div>
  )
}

export function CookbookPage({ slug, onSignUp, onLogin }) {
  const { t } = useI18n()
  const book = getCookbook(slug)
  useDocumentHead(book ? { ...cookbookMeta(book), jsonLd: [cookbookProductJsonLd(book)] } : NO_HEAD)
  if (!book) {
    return (
      <Shell onSignUp={onSignUp} onLogin={onLogin}>
        <section className="cb-hero"><h1 className="cb-h1">{t('cookbooks.book.notFound')}</h1>
          <a className="cb-btn cb-btn-ghost" href="/cookbooks">{t('cookbooks.book.back')}</a></section>
      </Shell>
    )
  }
  return (
    <Shell onSignUp={onSignUp} onLogin={onLogin}>
      <nav className="cb-crumb"><a href="/cookbooks">← {t('cookbooks.book.back')}</a></nav>
      <section className="cb-product">
        <div className="cb-product-cover"><img src={coverUrl(book)} alt={`${book.title} cookbook cover`} width="720" height="900" /></div>
        <div className="cb-product-info">
          <p className="cb-eyebrow">{book.tagline}</p>
          <h1 className="cb-h1 cb-h1-left">{book.title}</h1>
          <p className="cb-sub">{t('cookbooks.index.recipes')}</p>
          <p className="cb-price cb-price-lg">{formatPrice(book.priceCents)}</p>
          {book.description.map((p, i) => <p key={i} className="cb-body">{p}</p>)}
          <BuyButton book={book} />
        </div>
      </section>

      <section className="cb-section">
        <h2 className="cb-h2">{t('cookbooks.book.peek')}</h2>
        <div className="cb-samples">
          {book.samples.map(s => <img key={s.src} src={sampleUrl(book, s)} alt={s.alt} loading="lazy" />)}
        </div>
      </section>

      <section className="cb-section cb-two">
        <div>
          <h2 className="cb-h2">{t('cookbooks.book.inside')}</h2>
          <ul className="cb-list">{book.inside.map(x => <li key={x}>{x}</li>)}</ul>
        </div>
        <div>
          <h2 className="cb-h2">{t('cookbooks.book.favorites')}</h2>
          <ul className="cb-list">{book.highlights.map(x => <li key={x}>{x}</li>)}</ul>
          <h2 className="cb-h2">{t('cookbooks.book.format')}</h2>
          <p className="cb-body">{t('cookbooks.book.formatBody')}</p>
        </div>
      </section>

      <section className="cb-section cb-center">
        <BuyButton book={book} testId="cookbook-buy-bottom" />
        <p className="cb-fine">{t('cookbooks.book.finalSale')}</p>
        <p className="cb-fine">{t('cookbooks.book.disclaimer')}</p>
      </section>
    </Shell>
  )
}

// ── Download list (shared by thank-you and /cookbooks/download) ─────────────
// Messages come from the page's language, not the server's (English) text.
export function downloadError(status, t) {
  if (status === 404) return t('cookbooks.err.notInOrder')
  if (status === 429) return t('cookbooks.err.limit')
  if (status === 503) return t('cookbooks.err.unavailable')
  return t('cookbooks.err.generic')
}

function DownloadList({ token, books }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const download = async (slug) => {
    setBusy(slug); setError('')
    try {
      const r = await requestDownload(token, slug)
      if (r.ok && r.body.url) window.location.assign(r.body.url)
      else setError(downloadError(r.status, t))
    } catch { setError(t('cookbooks.download.invalid')) }
    setBusy('')
  }
  return (
    <div className="cb-downloads">
      {books.map(b => (
        <div key={b.slug} className="cb-download-row">
          <img src={b.cover} alt="" width="72" height="90" />
          <div className="cb-download-text"><strong>{b.title}</strong><span>PDF</span></div>
          <button type="button" className="cb-btn cb-btn-primary cb-btn-sm" onClick={() => download(b.slug)} disabled={!!busy} data-testid={`cookbook-download-${b.slug}`}>
            {busy === b.slug ? t('cookbooks.download.preparing') : t('cookbooks.download.button')}
          </button>
        </div>
      ))}
      {error && <p className="cb-error" role="alert">{error}</p>}
    </div>
  )
}

// ── /cookbooks/thank-you?session_id= ────────────────────────────────────────
// What the thank-you page shows for a /api/cookbooks/confirm answer.
// (The server's own "status: paid" must never overwrite the page status.)
export function thanksStateFrom(r, tries = 0) {
  if (r.status === 202 && tries < 10) return { status: 'pending' }
  if (r.ok && r.body?.status === 'paid' && r.body.token && Array.isArray(r.body.books)) {
    return { ...r.body, status: 'ready' }
  }
  return { status: 'error' }
}

export function CookbookThankYou({ onSignUp, onLogin, initialState }) {
  const { t } = useI18n()
  useDocumentHead(NO_HEAD)
  const [state, setState] = useState(initialState || { status: 'checking' })
  useEffect(() => {
    if (initialState) return
    const id = new URLSearchParams(window.location.search).get('session_id') || ''
    let tries = 0, stop = false
    const run = async () => {
      try {
        const r = await confirmOrder(id)
        if (stop) return
        const next = thanksStateFrom(r, tries++)
        setState(next)
        if (next.status === 'pending') { setTimeout(run, 3000); return }
        // Keep the reusable download link in the address bar, not the Stripe id.
        if (next.status === 'ready') { try { window.history.replaceState(null, '', `/cookbooks/download?t=${next.token}`) } catch {} }
      } catch { if (!stop) setState({ status: 'error' }) }
    }
    run()
    return () => { stop = true }
  }, [])

  return (
    <Shell onSignUp={onSignUp} onLogin={onLogin}>
      <section className="cb-hero cb-narrow">
        <p className="cb-eyebrow">🌿 Old2New Cookbooks</p>
        <h1 className="cb-h1">{t('cookbooks.thanks.title')}</h1>
        {state.status === 'checking' && <p className="cb-lead">{t('cookbooks.thanks.checking')}</p>}
        {state.status === 'pending' && <p className="cb-lead">{t('cookbooks.thanks.pending')}</p>}
        {state.status === 'error' && <p className="cb-lead" role="alert">{t('cookbooks.thanks.error')}</p>}
        {state.status === 'ready' && (
          <>
            <p className="cb-lead">{t('cookbooks.thanks.ready')}</p>
            <DownloadList token={state.token} books={state.books} />
            <p className="cb-fine">{state.emailed ? t('cookbooks.thanks.emailed', { email: state.email }) : t('cookbooks.thanks.notEmailed', { email: state.email })}</p>
          </>
        )}
      </section>
    </Shell>
  )
}

// ── /cookbooks/download?t= ───────────────────────────────────────────────────
export function CookbookDownload({ onSignUp, onLogin }) {
  const { t } = useI18n()
  useDocumentHead(NO_HEAD)
  const [token] = useState(() => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('t') || ''))
  const [state, setState] = useState({ status: 'loading' })
  useEffect(() => {
    loadLibrary(token)
      .then(r => setState(r.ok ? { status: 'ready', books: r.body.books } : { status: 'invalid' }))
      .catch(() => setState({ status: 'invalid' }))
  }, [token])
  return (
    <Shell onSignUp={onSignUp} onLogin={onLogin}>
      <section className="cb-hero cb-narrow">
        <p className="cb-eyebrow">🌿 Old2New Cookbooks</p>
        <h1 className="cb-h1">{t('cookbooks.download.title')}</h1>
        {state.status === 'loading' && <p className="cb-lead">{t('cookbooks.download.loading')}</p>}
        {state.status === 'invalid' && (
          <>
            <p className="cb-lead" role="alert">{t('cookbooks.download.invalid')}</p>
            <a className="cb-btn cb-btn-ghost" href="/cookbooks/find">{t('cookbooks.index.findCta')}</a>
          </>
        )}
        {state.status === 'ready' && (
          <>
            <p className="cb-lead">{t('cookbooks.download.lead')}</p>
            <DownloadList token={token} books={state.books} />
          </>
        )}
      </section>
    </Shell>
  )
}

// ── /cookbooks/find ──────────────────────────────────────────────────────────
export function CookbookFind({ onSignUp, onLogin }) {
  const { t } = useI18n()
  useDocumentHead({ ...NO_HEAD, title: 'Find my cookbooks | Old2New', canonical: `${COOKBOOKS_META.canonical}/find` })
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const r = await recoverDownloads(email)
      setMsg(r.ok ? { ok: true, text: t('cookbooks.find.sent') }
        : { ok: false, text: r.status === 400 ? t('cookbooks.find.invalidEmail') : r.status === 429 ? t('cookbooks.err.tooMany') : r.status === 503 ? t('cookbooks.err.unavailable') : t('cookbooks.err.generic') })
    } catch { setMsg({ ok: false, text: t('cookbooks.err.generic') }) }
    setBusy(false)
  }
  return (
    <Shell onSignUp={onSignUp} onLogin={onLogin}>
      <section className="cb-hero cb-narrow">
        <p className="cb-eyebrow">🌿 Old2New Cookbooks</p>
        <h1 className="cb-h1">{t('cookbooks.find.title')}</h1>
        <p className="cb-lead">{t('cookbooks.find.lead')}</p>
        <form className="cb-form" onSubmit={submit}>
          <label htmlFor="cb-email">{t('cookbooks.find.email')}</label>
          <input id="cb-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} data-testid="cookbook-find-email" />
          <button type="submit" className="cb-btn cb-btn-primary" disabled={busy} data-testid="cookbook-find-submit">
            {busy ? t('cookbooks.find.sending') : t('cookbooks.find.submit')}
          </button>
        </form>
        {msg && <p className={msg.ok ? 'cb-success' : 'cb-error'} role="status">{msg.text}</p>}
        <p className="cb-fine">{t('cookbooks.find.help')}</p>
      </section>
    </Shell>
  )
}
