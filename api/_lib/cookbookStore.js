// Website cookbook store: one-time Stripe Checkout, order records, private PDF
// delivery and download recovery. Completely separate from app subscriptions:
// it never reads or writes profiles, plans, usage or saved recipes, and it
// uses its own Stripe webhook endpoint (api/cookbooks/webhook.js), so the
// subscription webhook (api/webhook.js) is untouched.
//
// Access model
// - Each order gets a download link: /cookbooks/download?t=<token>.
//   token = HMAC-SHA256(COOKBOOK_LINK_SECRET, "<order id>:<token_version>").
//   Only sha256(token) is stored, so a database read cannot be turned into a
//   working link, and a link can be re-sent at any time without storing it.
// - PDFs live in the PRIVATE storage bucket "cookbooks". A download is a
//   signed URL that expires after 10 minutes; there is no public file URL.
import { createHmac, createHash, randomUUID } from 'node:crypto'
import { COOKBOOKS, getCookbook, formatPrice } from '../../src/data/cookbooks.js'

export const BUCKET = 'cookbooks'
export const SIGNED_URL_SECONDS = 600
export const MAX_DOWNLOADS_PER_ORDER = 50
export const SITE = 'https://old2new.app'
const FROM = 'Old2New Cookbooks <cookbooks@old2new.app>'
const RETURN_ORIGINS = ['https://old2new.app', 'https://www.old2new.app', 'http://localhost:5173', 'http://localhost:5174', 'http://localhost:4173']

// ── Configuration ────────────────────────────────────────────────────────────
// COOKBOOK_STRIPE_SECRET_KEY (Preview: a test key) falls back to the app's
// STRIPE_SECRET_KEY (same Stripe account). Outside production a LIVE key is
// refused, so a preview can never take a real payment.
export function cookbookStripeKey(env = process.env) {
  const key = env.COOKBOOK_STRIPE_SECRET_KEY || env.STRIPE_SECRET_KEY || ''
  if (!key) return { error: 'not_configured' }
  if (env.VERCEL_ENV !== 'production' && /^(sk|rk)_live_/.test(key)) return { error: 'live_key_outside_production' }
  return { key, livemode: /^(sk|rk)_live_/.test(key) }
}

export function linkSecret(env = process.env) {
  const s = env.COOKBOOK_LINK_SECRET || ''
  return s.length >= 32 ? s : null
}

export function returnBase(origin, env = process.env) {
  if (RETURN_ORIGINS.includes(origin)) return origin
  // Vercel previews: allow only this deployment's own URL.
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_URL && origin === `https://${env.VERCEL_URL}`) return origin
  if (env.VERCEL_ENV === 'preview' && env.VERCEL_BRANCH_URL && origin === `https://${env.VERCEL_BRANCH_URL}`) return origin
  return SITE
}

// The site the buyer is on. Browsers send no Origin header on same-origin GET
// requests (the thank-you page's confirm call), so fall back to the host the
// request was made to. Either way returnBase() only accepts known addresses.
export function requestOrigin(req) {
  if (req?.headers?.origin) return req.headers.origin
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim()
  if (!host) return undefined
  return `${host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https'}://${host}`
}
export const baseFor = (req, env = process.env) => returnBase(requestOrigin(req), env)

// ── Tokens ───────────────────────────────────────────────────────────────────
export function orderToken(secret, orderId, version = 1) {
  return createHmac('sha256', secret).update(`${orderId}:${version}`).digest('base64url')
}
export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex')
export const isTokenShape = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t)
export const normEmail = (e) => String(e || '').trim().toLowerCase()
export const isEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(String(e || '')) && String(e).length <= 254
export const downloadLink = (base, token) => `${base}/cookbooks/download?t=${token}`

// ── Checkout ─────────────────────────────────────────────────────────────────
// Stripe Tax (pay-as-you-go, no monthly fee) is used when COOKBOOK_STRIPE_TAX=on.
// It needs Stripe Tax activated in the Dashboard (head office address +
// registrations); tax is only added where the business is registered.
// Prices are tax-exclusive: the book is $12.99 and any sales tax due in the
// buyer's state is shown and added at checkout.
export const EBOOK_TAX_CODE = 'txcd_10302000'   // Digital Books - downloaded - non subscription - with permanent rights
export const stripeTaxOn = (env = process.env) => String(env.COOKBOOK_STRIPE_TAX || '').toLowerCase() === 'on'

export function checkoutParams(book, { base, language, tax = false }) {
  return {
    mode: 'payment',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'usd',
        unit_amount: book.priceCents,
        ...(tax ? { tax_behavior: 'exclusive' } : {}),
        product_data: {
          name: `${book.title} (digital cookbook, PDF)`,
          description: '50-recipe digital cookbook. Instant PDF download.',
          images: [`${SITE}/cookbooks/${book.slug}/cover.jpg`],
          tax_code: EBOOK_TAX_CODE,
        },
      },
    }],
    ...(tax ? { automatic_tax: { enabled: true }, billing_address_collection: 'required' } : {}),
    success_url: `${base}/cookbooks/thank-you?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/cookbooks/${book.slug}`,
    locale: language === 'es' ? 'es' : 'en',
    metadata: { kind: 'cookbook', book: book.slug },
    payment_intent_data: {
      description: `Old2New cookbook: ${book.title}`,
      metadata: { kind: 'cookbook', book: book.slug },
    },
    custom_text: {
      submit: { message: 'Instant PDF download after payment. Digital cookbooks are final sale. No subscription needed.' },
    },
  }
}

// Is this a paid cookbook purchase we sold? Checked against Stripe's own copy
// of the session, never the browser's word.
export function verifySession(session) {
  if (!session || session.object !== 'checkout.session') return { ok: false, reason: 'not_a_session' }
  if (session.mode !== 'payment' || session.metadata?.kind !== 'cookbook') return { ok: false, reason: 'not_cookbook' }
  if (session.payment_status !== 'paid') return { ok: false, reason: 'unpaid' }
  const book = getCookbook(session.metadata?.book, { includeHidden: true })
  if (!book) return { ok: false, reason: 'unknown_book' }
  // The book's price before tax must match; sales tax (if any) comes on top.
  const subtotal = session.amount_subtotal ?? session.amount_total
  const tax = session.total_details?.amount_tax || 0
  if (session.currency !== 'usd' || subtotal !== book.priceCents || session.amount_total !== subtotal + tax) return { ok: false, reason: 'amount_mismatch' }
  const email = normEmail(session.customer_details?.email || session.customer_email)
  if (!isEmail(email)) return { ok: false, reason: 'no_email' }
  return { ok: true, book, email }
}

// ── Orders ───────────────────────────────────────────────────────────────────
const ORDER_COLS = 'id, source, email, books, token_version, email_sent_at, download_count, revoked_at, livemode, created_at'

// Records a verified Stripe purchase once (stripe_session_id is unique).
// Returns the order and its download token.
export async function recordStripeOrder(admin, secret, session, verified) {
  const existing = await admin.from('cookbook_orders').select(ORDER_COLS).eq('stripe_session_id', session.id).maybeSingle()
  if (existing.error) throw new Error(`orders read failed: ${existing.error.message}`)
  if (existing.data) return { order: existing.data, token: orderToken(secret, existing.data.id, existing.data.token_version), created: false }

  const id = randomUUID()
  const token = orderToken(secret, id, 1)
  const row = {
    id, source: 'stripe', stripe_session_id: session.id, livemode: !!session.livemode,
    email: verified.email, books: [verified.book.slug],
    amount_total: session.amount_total, currency: session.currency,
    token_hash: hashToken(token), token_version: 1,
  }
  const ins = await admin.from('cookbook_orders').insert(row).select(ORDER_COLS).single()
  if (ins.error) {
    if (ins.error.code === '23505') return recordStripeOrder(admin, secret, session, verified)   // raced with the webhook
    throw new Error(`order insert failed: ${ins.error.message}`)
  }
  return { order: ins.data, token, created: true }
}

export async function findOrderByToken(admin, token) {
  if (!isTokenShape(token)) return null
  const r = await admin.from('cookbook_orders').select(ORDER_COLS).eq('token_hash', hashToken(token)).maybeSingle()
  if (r.error) throw new Error(`orders read failed: ${r.error.message}`)
  return r.data && !r.data.revoked_at ? r.data : null
}

export function libraryFor(order) {
  return order.books.map(slug => getCookbook(slug, { includeHidden: true })).filter(Boolean)
    .map(b => ({ slug: b.slug, title: b.title, cover: `/cookbooks/${b.slug}/cover.jpg` }))
}

// A fresh 10-minute signed URL for one book in the order.
export async function signedDownload(admin, order, slug) {
  if (!order.books.includes(slug)) return { error: 'not_in_order' }
  if ((order.download_count || 0) >= MAX_DOWNLOADS_PER_ORDER) return { error: 'limit' }
  const book = getCookbook(slug, { includeHidden: true })
  if (!book) return { error: 'not_in_order' }
  const s = await admin.storage.from(BUCKET).createSignedUrl(book.pdf.path, SIGNED_URL_SECONDS, { download: book.pdf.fileName })
  if (s.error || !s.data?.signedUrl) return { error: 'file_unavailable', detail: s.error?.message }
  await admin.from('cookbook_orders').update({ download_count: (order.download_count || 0) + 1, last_download_at: new Date().toISOString() }).eq('id', order.id)
  return { url: s.data.signedUrl }
}

// ── Email ────────────────────────────────────────────────────────────────────
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }

export function purchaseEmail({ books, link }) {
  const names = books.map(b => b.title)
  const list = names.join(', ')
  const subject = names.length === 1 ? `Your cookbook is ready: ${names[0]}` : 'Your Old2New cookbooks are ready'
  const text = [
    'Thank you for your order!',
    '',
    `Download ${list} here:`,
    link,
    '',
    'Keep this email: the link works whenever you need to download again.',
    `Lost it? Visit ${SITE}/cookbooks/find and we'll email it to you again.`,
    '',
    'Same comfort. Made new.',
    'Old2New Healthy Recipes · old2new.app',
    'Questions? Reply to admin@old2new.app.',
  ].join('\n')
  const html = `<!doctype html><html><body style="margin:0;background:#F7F4EF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<p style="font-size:15px;font-weight:700;margin:0 0 24px">🌿 Old<span style="color:#F59E0B">2</span><span style="color:#16A34A">New</span> Cookbooks</p>
<div style="background:#fff;border-radius:14px;padding:28px 24px;border:1px solid #EDE8E1">
<h1 style="font-family:Georgia,serif;font-size:24px;font-weight:600;margin:0 0 12px">Thank you for your order!</h1>
<p style="font-size:15px;line-height:1.6;margin:0 0 22px">Your copy of <strong>${esc(list)}</strong> is ready to download.</p>
<p style="margin:0 0 22px"><a href="${esc(link)}" style="display:inline-block;background:#16A34A;color:#fff;text-decoration:none;font-weight:600;padding:14px 26px;border-radius:8px">Download your cookbook</a></p>
<p style="font-size:13px;line-height:1.6;color:#6B7280;margin:0">Keep this email: the button works whenever you need to download again. Lost it? Visit <a href="${SITE}/cookbooks/find" style="color:#16A34A">old2new.app/cookbooks/find</a> and we'll send it again.</p>
</div>
<p style="font-size:12px;color:#6B7280;text-align:center;margin:20px 0 0">Same comfort. Made new. · <a href="${SITE}" style="color:#6B7280">old2new.app</a><br>Questions? Write to admin@old2new.app</p>
</div></body></html>`
  return { subject, text, html }
}

export function recoveryEmail({ links }) {
  const subject = 'Your Old2New cookbook downloads'
  const lines = links.map(l => `${l.titles.join(', ')}: ${l.link}`)
  const text = ['Here are the download links for the cookbooks bought with this email address:', '', ...lines, '', 'Old2New Healthy Recipes · old2new.app', 'Questions? Reply to admin@old2new.app.'].join('\n')
  const html = `<!doctype html><html><body style="margin:0;background:#F7F4EF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111827">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
<p style="font-size:15px;font-weight:700;margin:0 0 24px">🌿 Old<span style="color:#F59E0B">2</span><span style="color:#16A34A">New</span> Cookbooks</p>
<div style="background:#fff;border-radius:14px;padding:28px 24px;border:1px solid #EDE8E1">
<h1 style="font-family:Georgia,serif;font-size:22px;font-weight:600;margin:0 0 14px">Your cookbook downloads</h1>
${links.map(l => `<p style="margin:0 0 14px;font-size:15px"><strong>${esc(l.titles.join(', '))}</strong><br><a href="${esc(l.link)}" style="color:#16A34A">Download</a></p>`).join('')}
</div>
<p style="font-size:12px;color:#6B7280;text-align:center;margin:20px 0 0">Old2New Healthy Recipes · old2new.app · admin@old2new.app</p>
</div></body></html>`
  return { subject, text, html }
}

// Sends the purchase email once per order, even if the success page and the
// webhook both finish the order at the same moment.
export async function sendPurchaseEmailOnce(admin, mailer, order, token, base = SITE) {
  if (order.email_sent_at) return { sent: false, reason: 'already_sent' }
  const claim = await admin.from('cookbook_orders').update({ email_sent_at: new Date().toISOString() })
    .eq('id', order.id).is('email_sent_at', null).select('id')
  if (claim.error) throw new Error(`email claim failed: ${claim.error.message}`)
  if (!claim.data || claim.data.length === 0) return { sent: false, reason: 'already_sent' }
  const msg = purchaseEmail({ books: libraryFor(order), link: downloadLink(base, token) })
  try {
    await mailer({ from: FROM, to: order.email, replyTo: 'admin@old2new.app', ...msg })
    return { sent: true }
  } catch (err) {
    // Release the claim so the webhook retry (or the next visit) sends it.
    await admin.from('cookbook_orders').update({ email_sent_at: null }).eq('id', order.id)
    throw err
  }
}

export async function sendRecovery(admin, mailer, secret, email, base = SITE) {
  const r = await admin.from('cookbook_orders').select(ORDER_COLS).eq('email', email).is('revoked_at', null)
  if (r.error) throw new Error(`orders read failed: ${r.error.message}`)
  const orders = (r.data || []).filter(o => o.books?.length)
  if (!orders.length) return { sent: false }
  const links = orders.map(o => ({ titles: libraryFor(o).map(b => b.title), link: downloadLink(base, orderToken(secret, o.id, o.token_version)) }))
  await mailer({ from: FROM, to: email, replyTo: 'admin@old2new.app', ...recoveryEmail({ links }) })
  return { sent: true, count: orders.length }
}

export function resendMailer(apiKey, ResendCtor) {
  const resend = new ResendCtor(apiKey)
  return async (msg) => {
    const { error } = await resend.emails.send(msg)
    if (error) throw new Error(error.message || 'Resend returned an error')
  }
}

export const describeBooks = (slugs) => slugs.map(s => COOKBOOKS.find(b => b.slug === s)?.title || s)
export { formatPrice }
