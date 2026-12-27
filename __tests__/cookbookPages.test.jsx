// Cookbook store pages rendered in English and Spanish (server-side, no network),
// plus the thank-you page decision that once hid the download button.
import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from '../src/i18n/index.jsx'
import {
  CookbooksIndex, CookbookPage, CookbookThankYou, CookbookDownload, CookbookFind, thanksStateFrom, downloadError,
} from '../src/components/CookbookPages.jsx'
import { VISIBLE_COOKBOOKS } from '../src/data/cookbooks.js'
import { translate } from '../src/i18n/index.jsx'

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const html = (el, lang) => renderToStaticMarkup(<I18nProvider initialLang={lang}>{el}</I18nProvider>)
const noop = () => {}

describe('storefront pages', () => {
  it('lists all five cookbooks at $12.99 with real covers', () => {
    const out = html(<CookbooksIndex onSignUp={noop} onLogin={noop} />, 'en')
    for (const b of VISIBLE_COOKBOOKS) {
      expect(out).toContain(`data-testid="cookbook-card-${b.slug}"`)
      expect(out).toContain(`/cookbooks/${b.slug}/cover.jpg`)
    }
    expect(out.match(/\$12\.99/g)).toHaveLength(5)
  })
  it.each(VISIBLE_COOKBOOKS.map(b => [b.slug]))('%s page renders in English and Spanish with a Buy button', (slug) => {
    const en = html(<CookbookPage slug={slug} onSignUp={noop} onLogin={noop} />, 'en')
    const es = html(<CookbookPage slug={slug} onSignUp={noop} onLogin={noop} />, 'es')
    expect(en).toContain('Buy now · $12.99')
    expect(es).toContain('Comprar ahora · $12.99')
    expect(es).not.toContain('Buy now')
    expect(es).toContain('Qué incluye')
  })
  it('download, find and thank-you pages render in both languages', () => {
    expect(html(<CookbookFind onSignUp={noop} onLogin={noop} />, 'es')).toContain('Encontrar mis recetarios')
    expect(html(<CookbookDownload onSignUp={noop} onLogin={noop} />, 'en')).toContain('Your cookbooks')
    expect(html(<CookbookThankYou onSignUp={noop} onLogin={noop} />, 'es')).toContain('¡Gracias por tu compra!')
  })
})

describe('thank-you page', () => {
  const paid = { status: 200, ok: true, body: { status: 'paid', token: 'T'.repeat(43), books: [{ slug: 'comfort-food-made-new', title: 'Comfort Food, Made New', cover: '/c.jpg' }], email: 'b@example.com', emailed: true } }
  it('a paid answer shows the download button (regression: server "status: paid" hid it)', () => {
    const s = thanksStateFrom(paid)
    expect(s.status).toBe('ready')
    const out = html(<CookbookThankYou onSignUp={noop} onLogin={noop} initialState={s} />, 'es')
    expect(out).toContain('data-testid="cookbook-download-comfort-food-made-new"')
    expect(out).toContain('Descargar PDF')
    expect(out).toContain('b@example.com')
  })
  it('pending while Stripe finishes, then gives up gracefully; errors never show a download', () => {
    expect(thanksStateFrom({ status: 202, ok: false, body: { status: 'pending' } }, 0).status).toBe('pending')
    expect(thanksStateFrom({ status: 202, ok: false, body: { status: 'pending' } }, 10).status).toBe('error')
    expect(thanksStateFrom({ status: 404, ok: false, body: {} }).status).toBe('error')
    expect(thanksStateFrom({ status: 200, ok: true, body: { status: 'paid' } }).status).toBe('error')
  })
  it('download errors are shown in the page language', () => {
    const t = (k) => translate('es', k)
    expect(downloadError(404, t)).toBe('Ese recetario no forma parte de este pedido.')
    expect(downloadError(429, t)).toContain('límite')
    expect(downloadError(500, t)).toBe('Algo salió mal. Inténtalo de nuevo.')
  })
})
