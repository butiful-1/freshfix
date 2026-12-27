// Website cookbook store: checkout, confirmation, webhook, download links and
// recovery. Fake Supabase + fake Stripe, real Stripe signature checking, no network.
import { describe, it, expect, beforeEach } from 'vitest'
import Stripe from 'stripe'
import { randomUUID } from 'node:crypto'
import { makeHandler as checkoutHandler } from '../api/cookbooks/checkout.js'
import { makeHandler as confirmHandler } from '../api/cookbooks/confirm.js'
import { makeHandler as accessHandler } from '../api/cookbooks/access.js'
import { makeHandler as recoverHandler } from '../api/cookbooks/recover.js'
import { makeHandler as webhookHandler } from '../api/cookbooks/webhook.js'
import {
  cookbookStripeKey, verifySession, orderToken, hashToken, checkoutParams, returnBase, MAX_DOWNLOADS_PER_ORDER,
} from '../api/_lib/cookbookStore.js'
import { COOKBOOKS, VISIBLE_COOKBOOKS, getCookbook } from '../src/data/cookbooks.js'
import { cookbookRoute } from '../src/cookbookClient.js'
import { isPublicPath } from '../src/authState.js'

const SECRET = 'x'.repeat(48)
const WHSEC = 'whsec_test_cookbooks'
const ENV = { VERCEL_ENV: 'preview', COOKBOOK_STRIPE_SECRET_KEY: 'sk_test_cookbooks', COOKBOOK_LINK_SECRET: SECRET, COOKBOOK_STRIPE_WEBHOOK_SECRET: WHSEC }

// ── Fakes ────────────────────────────────────────────────────────────────────
function fakeDb() {
  const db = { cookbook_orders: [] }
  const touched = new Set()
  const signed = []
  function builder(table) {
    touched.add(table)
    let op = 'select', payload, filters = [], wantRows = false, single = null
    const api = {
      select() { if (op !== 'select') wantRows = true; return api },
      insert(o) { op = 'insert'; payload = o; return api },
      update(o) { op = 'update'; payload = o; return api },
      eq(c, v) { filters.push(r => r[c] === v); return api },
      is(c, v) { filters.push(r => (r[c] ?? null) === v); return api },
      maybeSingle() { single = 'maybe'; return run() },
      single() { single = 'one'; return run() },
      then(a, b) { return run().then(a, b) },
    }
    async function run() {
      const rows = db[table]
      if (op === 'insert') {
        if (rows.some(r => r.stripe_session_id && r.stripe_session_id === payload.stripe_session_id)) return { data: null, error: { code: '23505', message: 'duplicate' } }
        const row = { email_sent_at: null, download_count: 0, revoked_at: null, created_at: new Date().toISOString(), ...payload }
        rows.push(row); return { data: { ...row }, error: null }
      }
      const hit = rows.filter(r => filters.every(f => f(r)))
      if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); return { data: wantRows ? hit.map(r => ({ id: r.id })) : null, error: null } }
      if (single === 'maybe') return { data: hit[0] ? { ...hit[0] } : null, error: null }
      if (single === 'one') return hit[0] ? { data: { ...hit[0] }, error: null } : { data: null, error: { code: 'PGRST116' } }
      return { data: hit.map(r => ({ ...r })), error: null }
    }
    return api
  }
  return {
    db, touched, signed,
    from: builder,
    storage: { from: (bucket) => ({ createSignedUrl: async (path, secs, opts) => { signed.push({ bucket, path, secs, opts }); return { data: { signedUrl: `https://store.example/${bucket}/${path}?token=signed&exp=${secs}` }, error: null } } }) },
  }
}

const realStripe = new Stripe('sk_test_signing_only')
function fakeStripe(sessions = {}) {
  const created = []
  return {
    created,
    checkout: { sessions: {
      create: async (p) => { created.push(p); return { id: 'cs_test_new', url: 'https://checkout.stripe.com/c/pay/cs_test_new' } },
      retrieve: async (id) => { if (!sessions[id]) throw new Error('No such checkout.session'); return sessions[id] },
    } },
    webhooks: realStripe.webhooks,
  }
}

const paidSession = (over = {}) => ({
  object: 'checkout.session', id: 'cs_test_' + 'a'.repeat(30), mode: 'payment', payment_status: 'paid', livemode: false,
  currency: 'usd', amount_total: 1299, metadata: { kind: 'cookbook', book: 'comfort-food-made-new' },
  customer_details: { email: 'Buyer@Example.com' }, ...over,
})

function mockRes() {
  const r = { statusCode: 200, headers: {}, body: undefined }
  r.status = (c) => { r.statusCode = c; return r }
  r.json = (b) => { r.body = b; return r }
  r.end = () => r
  r.setHeader = (k, v) => { r.headers[k] = v }
  return r
}
const req = (o = {}) => ({ method: 'GET', headers: { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}` }, query: {}, body: {}, ...o })

let mails
const mailer = () => async (m) => { mails.push(m) }
beforeEach(() => { mails = [] })

// ── Catalog, routing, config ────────────────────────────────────────────────
describe('catalog and routing', () => {
  it('sells all five cookbooks at $12.99', () => {
    expect(VISIBLE_COOKBOOKS.map(b => b.slug)).toEqual(['comfort-food-made-new', 'high-protein-made-simple', 'diabetic-friendly-favorites', 'glp-1-friendly-favorites', 'mediterranean-made-easy'])
    expect(COOKBOOKS.every(b => b.priceCents === 1299)).toBe(true)
    expect(getCookbook('mediterranean-made-easy').title).toBe('Mediterranean Made Easy')
  })
  it('routes the cookbook paths and treats them as public pages', () => {
    expect(cookbookRoute('/cookbooks')).toEqual({ screen: 'cookbooks-index' })
    expect(cookbookRoute('/cookbooks/high-protein-made-simple/')).toEqual({ screen: 'cookbook-page', slug: 'high-protein-made-simple' })
    expect(cookbookRoute('/cookbooks/thank-you').screen).toBe('cookbook-thanks')
    expect(cookbookRoute('/cookbooks/download').screen).toBe('cookbook-download')
    expect(cookbookRoute('/cookbooks/find').screen).toBe('cookbook-find')
    expect(cookbookRoute('/recipes')).toBeNull()
    expect(isPublicPath('/cookbooks')).toBe(true)
    expect(isPublicPath('/cookbooks/find')).toBe(true)
  })
  it('never uses a LIVE Stripe key outside production', () => {
    expect(cookbookStripeKey({ VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'sk_live_abc' }).error).toBe('live_key_outside_production')
    expect(cookbookStripeKey({ VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'sk_live_abc', COOKBOOK_STRIPE_SECRET_KEY: 'sk_test_x' }).key).toBe('sk_test_x')
    expect(cookbookStripeKey({ VERCEL_ENV: 'production', STRIPE_SECRET_KEY: 'sk_live_abc' })).toEqual({ key: 'sk_live_abc', livemode: true })
    expect(cookbookStripeKey({}).error).toBe('not_configured')
  })
  it('only returns buyers to old2new.app or this preview deployment', () => {
    expect(returnBase('https://evil.example', {})).toBe('https://old2new.app')
    expect(returnBase('https://old2new.app', {})).toBe('https://old2new.app')
    expect(returnBase('https://x.vercel.app', { VERCEL_ENV: 'preview', VERCEL_URL: 'x.vercel.app' })).toBe('https://x.vercel.app')
    expect(returnBase('https://x.vercel.app', { VERCEL_ENV: 'production', VERCEL_URL: 'x.vercel.app' })).toBe('https://old2new.app')
  })
})

// ── Checkout ─────────────────────────────────────────────────────────────────
describe('POST /api/cookbooks/checkout', () => {
  it('creates a one-time payment at the catalog price, no account needed', async () => {
    const stripe = fakeStripe()
    const res = mockRes()
    await checkoutHandler({ stripeFor: () => stripe, env: ENV })(req({ method: 'POST', body: { book: 'diabetic-friendly-favorites', price: 1 } }), res)
    expect(res.statusCode).toBe(200)
    expect(res.body.url).toMatch(/^https:\/\/checkout\.stripe\.com\//)
    const p = stripe.created[0]
    expect(p.mode).toBe('payment')
    expect(p.line_items[0].price_data.unit_amount).toBe(1299)     // not the "price: 1" from the browser
    expect(p.metadata).toEqual({ kind: 'cookbook', book: 'diabetic-friendly-favorites' })
    expect(p).not.toHaveProperty('subscription_data')
    expect(p).not.toHaveProperty('client_reference_id')
    expect(p.success_url).toBe('https://old2new.app/cookbooks/thank-you?session_id={CHECKOUT_SESSION_ID}')
  })
  it('refuses unknown books', async () => {
    for (const book of ['nope', 'comfort-food-made-new-50-recipe-digital-cookbook', '']) {
      const res = mockRes()
      await checkoutHandler({ stripeFor: () => fakeStripe(), env: ENV })(req({ method: 'POST', body: { book } }), res)
      expect(res.statusCode).toBe(400)
    }
  })
  it('is unavailable (no charge possible) when only a live key exists on a preview', async () => {
    const res = mockRes()
    await checkoutHandler({ stripeFor: () => fakeStripe(), env: { VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'sk_live_x' } })(req({ method: 'POST', body: { book: 'comfort-food-made-new' } }), res)
    expect(res.statusCode).toBe(503)
  })
  it('Spanish checkout page when the site is in Spanish', () => {
    expect(checkoutParams(getCookbook('comfort-food-made-new'), { base: 'https://old2new.app', language: 'es' }).locale).toBe('es')
  })
  it('Stripe Tax: on only when COOKBOOK_STRIPE_TAX=on; e-book tax code; $12.99 plus tax', async () => {
    const stripe = fakeStripe()
    await checkoutHandler({ stripeFor: () => stripe, env: { ...ENV, COOKBOOK_STRIPE_TAX: 'on' } })(req({ method: 'POST', body: { book: 'mediterranean-made-easy' } }), mockRes())
    const p = stripe.created[0]
    expect(p.automatic_tax).toEqual({ enabled: true })
    expect(p.billing_address_collection).toBe('required')
    expect(p.line_items[0].price_data.tax_behavior).toBe('exclusive')
    expect(p.line_items[0].price_data.unit_amount).toBe(1299)
    expect(p.line_items[0].price_data.product_data.tax_code).toBe('txcd_10302000')
    const off = checkoutParams(getCookbook('mediterranean-made-easy'), { base: 'https://old2new.app' })
    expect(off).not.toHaveProperty('automatic_tax')
  })
  it('a taxed purchase ($12.99 + tax) is accepted; a discounted subtotal is not', () => {
    expect(verifySession(paidSession({ amount_subtotal: 1299, amount_total: 1406, total_details: { amount_tax: 107 } })).ok).toBe(true)
    expect(verifySession(paidSession({ amount_subtotal: 999, amount_total: 1081, total_details: { amount_tax: 82 } })).ok).toBe(false)
    expect(verifySession(paidSession({ amount_subtotal: 1299, amount_total: 1500, total_details: { amount_tax: 107 } })).ok).toBe(false)
  })
})

// ── Verification ─────────────────────────────────────────────────────────────
describe('verifySession (Stripe\'s copy is the only truth)', () => {
  it('accepts a paid cookbook session', () => {
    const v = verifySession(paidSession())
    expect(v.ok).toBe(true)
    expect(v.email).toBe('buyer@example.com')
  })
  it.each([
    ['unpaid', { payment_status: 'unpaid' }],
    ['app subscription checkout', { mode: 'subscription', metadata: { plan: 'wellness' } }],
    ['wrong amount', { amount_total: 100 }],
    ['wrong currency', { currency: 'eur' }],
    ['unknown book', { metadata: { kind: 'cookbook', book: 'free-stuff' } }],
    ['no email', { customer_details: {} }],
  ])('rejects %s', (_n, over) => { expect(verifySession(paidSession(over)).ok).toBe(false) })
})

// ── Confirm + email ──────────────────────────────────────────────────────────
describe('GET /api/cookbooks/confirm', () => {
  it('records the order once, emails once, and returns a working download token', async () => {
    const s = paidSession(); const stripe = fakeStripe({ [s.id]: s }); const admin = fakeDb()
    const h = confirmHandler({ stripeFor: () => stripe, adminFor: () => admin, mailerFor: mailer, env: ENV })
    const r1 = mockRes(); await h(req({ query: { session_id: s.id } }), r1)
    const r2 = mockRes(); await h(req({ query: { session_id: s.id } }), r2)
    expect(r1.statusCode).toBe(200)
    expect(r1.body.books.map(b => b.slug)).toEqual(['comfort-food-made-new'])
    expect(r2.body.token).toBe(r1.body.token)
    expect(admin.db.cookbook_orders).toHaveLength(1)
    expect(mails).toHaveLength(1)
    expect(mails[0].to).toBe('buyer@example.com')
    expect(mails[0].from).toBe('Old2New Cookbooks <cookbooks@old2new.app>')
    expect(mails[0].text).toContain(`/cookbooks/download?t=${r1.body.token}`)
    // Only the hash is stored; the token itself is not in the database.
    const row = admin.db.cookbook_orders[0]
    expect(row.token_hash).toBe(hashToken(r1.body.token))
    expect(JSON.stringify(row)).not.toContain(r1.body.token)
    expect([...admin.touched]).toEqual(['cookbook_orders'])   // no profiles / plans / usage
  })
  it('email link uses the site the buyer is on, even without an Origin header (regression: preview emails linked to old2new.app)', async () => {
    const PREVIEW = 'old2new-app-git-feature-cookbook-store-store-front-signal.vercel.app'
    const env = { ...ENV, VERCEL_BRANCH_URL: PREVIEW }
    const s = paidSession(); const admin = fakeDb()
    // Same-origin GET from the thank-you page: browsers send Host but no Origin.
    await confirmHandler({ stripeFor: () => fakeStripe({ [s.id]: s }), adminFor: () => admin, mailerFor: mailer, env })(
      req({ query: { session_id: s.id }, headers: { host: PREVIEW, 'x-forwarded-for': '10.9.9.9' } }), mockRes())
    expect(mails[0].text).toContain(`https://${PREVIEW}/cookbooks/download?t=`)
    expect(mails[0].text).not.toContain('https://old2new.app/cookbooks/download')
  })
  it('an unknown Host can never redirect email links away from old2new.app', async () => {
    const s = paidSession(); const admin = fakeDb()
    await confirmHandler({ stripeFor: () => fakeStripe({ [s.id]: s }), adminFor: () => admin, mailerFor: mailer, env: ENV })(
      req({ query: { session_id: s.id }, headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example', 'x-forwarded-for': '10.9.9.8' } }), mockRes())
    expect(mails[0].text).toContain('https://old2new.app/cookbooks/download?t=')
    expect(mails[0].text).not.toContain('evil.example')
  })
  it('says "pending" for an unpaid session and records nothing', async () => {
    const s = paidSession({ payment_status: 'unpaid' }); const admin = fakeDb()
    const res = mockRes()
    await confirmHandler({ stripeFor: () => fakeStripe({ [s.id]: s }), adminFor: () => admin, mailerFor: mailer, env: ENV })(req({ query: { session_id: s.id } }), res)
    expect(res.statusCode).toBe(202)
    expect(admin.db.cookbook_orders).toHaveLength(0)
  })
  it('refuses made-up and malformed session ids', async () => {
    for (const id of ['cs_test_' + 'z'.repeat(30), 'abc', '']) {
      const res = mockRes()
      await confirmHandler({ stripeFor: () => fakeStripe({}), adminFor: fakeDb, mailerFor: mailer, env: ENV })(req({ query: { session_id: id } }), res)
      expect([400, 404]).toContain(res.statusCode)
    }
  })
  it('an app subscription checkout id cannot unlock a cookbook', async () => {
    const s = paidSession({ mode: 'subscription', metadata: { plan: 'family' } })
    const res = mockRes()
    await confirmHandler({ stripeFor: () => fakeStripe({ [s.id]: s }), adminFor: fakeDb, mailerFor: mailer, env: ENV })(req({ query: { session_id: s.id } }), res)
    expect(res.statusCode).toBe(404)
  })
})

// ── Webhook ──────────────────────────────────────────────────────────────────
describe('POST /api/cookbooks/webhook', () => {
  const signed = (event) => {
    const payload = JSON.stringify(event)
    return { payload, header: realStripe.webhooks.generateTestHeaderString({ payload, secret: WHSEC }) }
  }
  it('fulfils a signed cookbook event once, even when replayed and after the success page', async () => {
    const s = paidSession(); const stripe = fakeStripe({ [s.id]: s }); const admin = fakeDb()
    const event = { id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: s.id, metadata: s.metadata } } }
    const { payload, header } = signed(event)
    const h = webhookHandler({ stripeFor: () => stripe, adminFor: () => admin, mailerFor: mailer, env: ENV, rawBody: async () => Buffer.from(payload) })
    for (let i = 0; i < 3; i++) { const res = mockRes(); await h(req({ method: 'POST', headers: { 'stripe-signature': header } }), res); expect(res.statusCode).toBe(200) }
    await confirmHandler({ stripeFor: () => stripe, adminFor: () => admin, mailerFor: mailer, env: ENV })(req({ query: { session_id: s.id } }), mockRes())
    expect(admin.db.cookbook_orders).toHaveLength(1)
    expect(mails).toHaveLength(1)
  })
  it('rejects a bad signature', async () => {
    const { payload } = signed({ type: 'checkout.session.completed', data: { object: {} } })
    const res = mockRes()
    await webhookHandler({ stripeFor: () => fakeStripe(), adminFor: fakeDb, mailerFor: mailer, env: ENV, rawBody: async () => Buffer.from(payload) })(req({ method: 'POST', headers: { 'stripe-signature': 't=1,v1=bad' } }), res)
    expect(res.statusCode).toBe(400)
  })
  it('ignores app subscription events entirely', async () => {
    const admin = fakeDb()
    const { payload, header } = signed({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_sub', mode: 'subscription', metadata: { plan: 'wellness' } } } })
    const res = mockRes()
    await webhookHandler({ stripeFor: () => fakeStripe(), adminFor: () => admin, mailerFor: mailer, env: ENV, rawBody: async () => Buffer.from(payload) })(req({ method: 'POST', headers: { 'stripe-signature': header } }), res)
    expect(res.body.ignored).toBe(true)
    expect(admin.touched.size).toBe(0)
  })
  it('refuses to run without its own signing secret', async () => {
    const res = mockRes()
    await webhookHandler({ env: { ...ENV, COOKBOOK_STRIPE_WEBHOOK_SECRET: '' } })(req({ method: 'POST' }), res)
    expect(res.statusCode).toBe(503)
  })
})

// ── Download access ──────────────────────────────────────────────────────────
describe('/api/cookbooks/access', () => {
  async function orderWithToken(admin, books = ['high-protein-made-simple']) {
    const id = randomUUID(); const token = orderToken(SECRET, id, 1)
    admin.db.cookbook_orders.push({ id, source: 'stripe', email: 'b@example.com', books, token_hash: hashToken(token), token_version: 1, download_count: 0, revoked_at: null, email_sent_at: 'x' })
    return token
  }
  it('lists the order and returns a 10-minute signed link from the PRIVATE bucket', async () => {
    const admin = fakeDb(); const t = await orderWithToken(admin)
    const h = accessHandler({ adminFor: () => admin })
    const list = mockRes(); await h(req({ query: { t } }), list)
    expect(list.body.books.map(b => b.slug)).toEqual(['high-protein-made-simple'])
    const dl = mockRes(); await h(req({ method: 'POST', body: { t, book: 'high-protein-made-simple' } }), dl)
    expect(dl.statusCode).toBe(200)
    expect(admin.signed[0]).toMatchObject({ bucket: 'cookbooks', path: 'high-protein-made-simple.pdf', secs: 600 })
    expect(admin.signed[0].opts.download).toBe('Old2New - High Protein, Made Simple.pdf')
    expect(admin.db.cookbook_orders[0].download_count).toBe(1)
    expect(dl.headers['Cache-Control']).toBe('no-store')
  })
  it('a token cannot download a book that is not in its order', async () => {
    const admin = fakeDb(); const t = await orderWithToken(admin)
    const res = mockRes(); await accessHandler({ adminFor: () => admin })(req({ method: 'POST', body: { t, book: 'comfort-food-made-new' } }), res)
    expect(res.statusCode).toBe(404)
    expect(admin.signed).toHaveLength(0)
  })
  it('wrong, tampered and revoked tokens get nothing', async () => {
    const admin = fakeDb(); const t = await orderWithToken(admin)
    const h = accessHandler({ adminFor: () => admin })
    for (const bad of ['', 'abc', t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'), orderToken('y'.repeat(48), randomUUID())]) {
      const res = mockRes(); await h(req({ query: { t: bad } }), res); expect(res.statusCode).toBe(404)
    }
    admin.db.cookbook_orders[0].revoked_at = new Date().toISOString()
    const res = mockRes(); await h(req({ query: { t } }), res); expect(res.statusCode).toBe(404)
  })
  it('stops at the per-order download cap', async () => {
    const admin = fakeDb(); const t = await orderWithToken(admin)
    admin.db.cookbook_orders[0].download_count = MAX_DOWNLOADS_PER_ORDER
    const res = mockRes(); await accessHandler({ adminFor: () => admin })(req({ method: 'POST', body: { t, book: 'high-protein-made-simple' } }), res)
    expect(res.statusCode).toBe(429)
  })
  it('a buyer of a now-hidden book can still download it', async () => {
    const admin = fakeDb(); const t = await orderWithToken(admin, ['mediterranean-made-easy'])
    const res = mockRes(); await accessHandler({ adminFor: () => admin })(req({ method: 'POST', body: { t, book: 'mediterranean-made-easy' } }), res)
    expect(res.statusCode).toBe(200)
  })
})

// ── Recovery ─────────────────────────────────────────────────────────────────
describe('POST /api/cookbooks/recover', () => {
  it('emails working links to a past buyer (incl. imported Shopify orders) and answers the same for strangers', async () => {
    const admin = fakeDb()
    const id = randomUUID()
    admin.db.cookbook_orders.push({ id, source: 'shopify', email: 'old@example.com', books: ['comfort-food-made-new'], token_hash: hashToken(orderToken(SECRET, id, 1)), token_version: 1, revoked_at: null })
    const h = recoverHandler({ adminFor: () => admin, mailerFor: mailer, env: ENV })
    const known = mockRes(); await h(req({ method: 'POST', body: { email: ' OLD@example.com ' } }), known)
    const stranger = mockRes(); await h(req({ method: 'POST', body: { email: 'nobody@example.com' } }), stranger)
    expect(known.body).toEqual(stranger.body)
    expect(mails).toHaveLength(1)
    expect(mails[0].to).toBe('old@example.com')
    expect(mails[0].text).toContain(`/cookbooks/download?t=${orderToken(SECRET, id, 1)}`)
  })
  it('rejects a bad email and limits repeated requests', async () => {
    const h = recoverHandler({ adminFor: fakeDb, mailerFor: mailer, env: ENV })
    const bad = mockRes(); await h(req({ method: 'POST', body: { email: 'not-an-email' } }), bad)
    expect(bad.statusCode).toBe(400)
    const codes = []
    for (let i = 0; i < 5; i++) { const r = mockRes(); await h(req({ method: 'POST', body: { email: 'spam@example.com' } }), r); codes.push(r.statusCode) }
    expect(codes.slice(0, 3)).toEqual([200, 200, 200])
    expect(codes.slice(3)).toEqual([429, 429])
  })
})
