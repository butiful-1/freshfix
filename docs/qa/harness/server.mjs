// Local QA harness for the website cookbook store. Runs the REAL handlers from
// ~/old2new-cookbooks/api/cookbooks/* on localhost with stand-ins for Stripe
// (a fake hosted checkout page with Pay / Decline / Cancel), Supabase (in-memory
// orders + a signed-URL file server streaming the real backup PDFs) and Resend
// (emails captured in memory). Nothing here talks to a real service.
import http from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { createHmac, randomBytes } from 'node:crypto'
import Stripe from '/Users/kimwallace/old2new-cookbooks/node_modules/stripe/esm/stripe.esm.node.js'

const WT = '/Users/kimwallace/old2new-cookbooks'
const { makeHandler: checkoutH } = await import(`${WT}/api/cookbooks/checkout.js`)
const { makeHandler: confirmH } = await import(`${WT}/api/cookbooks/confirm.js`)
const { makeHandler: accessH } = await import(`${WT}/api/cookbooks/access.js`)
const { makeHandler: recoverH } = await import(`${WT}/api/cookbooks/recover.js`)
const { makeHandler: webhookH } = await import(`${WT}/api/cookbooks/webhook.js`)
const { SIGNED_URL_SECONDS } = await import(`${WT}/api/_lib/cookbookStore.js`)

const PORT = 3201, BASE = `http://localhost:${PORT}`
const PDF_DIR = '/Users/kimwallace/old2new-cookbooks-store/backups/2026-12-26-migration/pdfs'
// Exactly the files uploaded to the private bucket (Diabetic = verified compressed copy).
const BUCKET_FILES = {
  'comfort-food-made-new.pdf': 'Comfort_Food_Made_New.pdf',
  'high-protein-made-simple.pdf': 'High_Protein_Made_Simple_Old2New_Cookbooks_REPLACEMENT.pdf',
  'diabetic-friendly-favorites.pdf': 'Old2New_Diabetic_Friendly_Favorites_FINAL_web-compressed.pdf',
  'glp-1-friendly-favorites.pdf': 'GLP-1-Friendly-Favorites-Old2New-Cookbook.pdf',
  'mediterranean-made-easy.pdf': 'Mediterranean Made Easy.pdf',
}
const WHSEC = 'whsec_qa_local_only'
const ENV = { VERCEL_ENV: 'preview', COOKBOOK_STRIPE_SECRET_KEY: 'sk_test_qa_local_fake', COOKBOOK_LINK_SECRET: randomBytes(36).toString('base64'), COOKBOOK_STRIPE_WEBHOOK_SECRET: WHSEC, COOKBOOK_STRIPE_TAX: 'on' }
const SIGN_KEY = randomBytes(32)
let clockOffset = 0
const now = () => Date.now() + clockOffset * 1000

// ── Fake Supabase ────────────────────────────────────────────────────────────
const db = { cookbook_orders: [] }
const touched = new Set()
function from(table) {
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
      if (payload.email !== payload.email.toLowerCase()) return { data: null, error: { code: '23514', message: 'check violation' } }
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
const sign = (path, exp) => createHmac('sha256', SIGN_KEY).update(`${path}:${exp}`).digest('hex')
const admin = {
  from,
  storage: { from: (bucket) => ({ createSignedUrl: async (path, secs, opts) => {
    if (bucket !== 'cookbooks' || !BUCKET_FILES[path]) return { data: null, error: { message: 'Object not found' } }
    const exp = Math.floor(now() / 1000) + secs
    return { data: { signedUrl: `${BASE}/storage/v1/object/sign/cookbooks/${encodeURIComponent(path)}?exp=${exp}&dl=${encodeURIComponent(opts?.download || '')}&sig=${sign(path, exp)}` }, error: null }
  } }) },
}

// ── Fake Resend ──────────────────────────────────────────────────────────────
const mails = []
const mailer = () => async (m) => { mails.push({ ...m, at: new Date().toISOString() }) }

// ── Fake Stripe (hosted checkout + sessions) ─────────────────────────────────
const realStripe = new Stripe('sk_test_signing_only')
const sessions = {}
const TAX = { AZ: 0.086 }   // sandbox registration: Arizona only (Phoenix combined rate)
const stripe = {
  checkout: { sessions: {
    create: async (p) => {
      const id = 'cs_test_qa' + randomBytes(16).toString('hex')
      sessions[id] = { object: 'checkout.session', id, mode: p.mode, payment_status: 'unpaid', status: 'open', livemode: false, currency: p.line_items[0].price_data.currency,
        amount_subtotal: p.line_items[0].price_data.unit_amount, amount_total: p.line_items[0].price_data.unit_amount, total_details: { amount_tax: 0 },
        metadata: p.metadata, customer_details: null, url: `${BASE}/__stripe/pay/${id}`, _params: p, _attempts: [] }
      return { id, url: sessions[id].url }
    },
    retrieve: async (id) => { const s = sessions[id]; if (!s) throw new Error('No such checkout.session'); const { _params, _attempts, ...pub } = s; return JSON.parse(JSON.stringify(pub)) },
  } },
  webhooks: realStripe.webhooks,
}
const webhookPayloads = []

// ── Vercel-style adapter ─────────────────────────────────────────────────────
function vres(res) {
  const r = { statusCode: 200, headers: {} }
  r.status = (c) => { r.statusCode = c; return r }
  r.setHeader = (k, v) => { r.headers[k] = v }
  r.json = (b) => { res.writeHead(r.statusCode, { ...r.headers, 'content-type': 'application/json' }); res.end(JSON.stringify(b)); return r }
  r.end = (b) => { res.writeHead(r.statusCode, r.headers); res.end(b); return r }
  return r
}
async function body(req) { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c) }

const handlers = {
  '/api/cookbooks/checkout': checkoutH({ stripeFor: () => stripe, env: ENV }),
  '/api/cookbooks/confirm': confirmH({ stripeFor: () => stripe, adminFor: () => admin, mailerFor: mailer, env: ENV }),
  '/api/cookbooks/access': accessH({ adminFor: () => admin }),
  '/api/cookbooks/recover': recoverH({ adminFor: () => admin, mailerFor: mailer, env: ENV }),
}
let lastRaw = null
const webhook = webhookH({ stripeFor: () => stripe, adminFor: () => admin, mailerFor: mailer, env: ENV, rawBody: async () => lastRaw })

async function fireWebhook(s) {
  const payload = JSON.stringify({ id: 'evt_qa' + randomBytes(8).toString('hex'), type: 'checkout.session.completed', data: { object: { id: s.id, mode: s.mode, metadata: s.metadata } } })
  webhookPayloads.push(payload)
  return deliver(payload)
}
async function deliver(payload, sigOverride) {
  lastRaw = Buffer.from(payload)
  const header = sigOverride || realStripe.webhooks.generateTestHeaderString({ payload, secret: WHSEC })
  let out
  const fake = { statusCode: 200, status(c) { this.statusCode = c; return this }, json(b) { out = { status: this.statusCode, body: b }; return this }, end() { out = { status: this.statusCode }; return this }, setHeader() {} }
  await webhook({ method: 'POST', headers: { 'stripe-signature': header } }, fake)
  return out
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
function payPage(s, msg = '') {
  const p = s._params, li = p.line_items[0].price_data
  return `<!doctype html><meta name=viewport content="width=device-width"><title>QA Checkout (fake Stripe)</title>
<body style="font-family:-apple-system,sans-serif;max-width:480px;margin:30px auto;padding:0 16px">
<p style="background:#fde68a;padding:8px;border-radius:6px">LOCAL QA STAND-IN for Stripe Checkout. No real service.</p>
<h2 id=product>${esc(li.product_data.name)}</h2><p>Price <b id=price>$${(li.unit_amount / 100).toFixed(2)}</b> · tax ${p.automatic_tax?.enabled ? 'automatic' : 'off'} · tax code ${esc(li.product_data.tax_code)} · behavior ${esc(li.tax_behavior)}</p>
<p id=msg style="color:#b91c1c">${esc(msg)}</p>
<form method=post action="/__stripe/pay/${s.id}">
<label>Email <input name=email id=email value="buyer.qa@example.com"></label><br><br>
<label>State <input name=state id=state value="AZ" size=3></label><br><br>
<label>Card <input name=card id=card value="4242424242424242"></label><br><br>
<button name=action value=pay id=pay>Pay</button>
<button name=action value=cancel id=cancel>Cancel / back</button>
</form>
<p><small>cancel_url: ${esc(p.cancel_url)}<br>success_url: ${esc(p.success_url)}</small></p></body>`
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, BASE)
  try {
    // API routes (real handlers)
    if (handlers[u.pathname] || u.pathname === '/api/cookbooks/webhook') {
      const raw = await body(req)
      if (u.pathname === '/api/cookbooks/webhook') {
        const out = await deliver(raw.toString(), req.headers['stripe-signature'] || 't=1,v1=none')
        res.writeHead(out.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(out.body || {}))
      }
      const vreq = { method: req.method, headers: { ...req.headers, 'x-forwarded-for': req.headers['x-qa-ip'] || '127.0.0.1' }, query: Object.fromEntries(u.searchParams), body: raw.length ? JSON.parse(raw.toString() || '{}') : {} }
      return await handlers[u.pathname](vreq, vres(res))
    }
    // Fake hosted checkout
    const m = u.pathname.match(/^\/__stripe\/pay\/(cs_test_qa[0-9a-f]+)$/)
    if (m) {
      const s = sessions[m[1]]
      if (!s) { res.writeHead(404); return res.end('no such session') }
      if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(payPage(s)) }
      const f = new URLSearchParams((await body(req)).toString())
      if (f.get('action') === 'cancel') { s._attempts.push('canceled'); res.writeHead(303, { location: s._params.cancel_url }); return res.end() }
      const card = (f.get('card') || '').replace(/\s/g, '')
      if (card === '4000000000000002') { s._attempts.push('declined'); res.writeHead(402, { 'content-type': 'text/html' }); return res.end(payPage(s, 'Your card was declined.')) }
      if (card === '4000000000009995') { s._attempts.push('insufficient_funds'); res.writeHead(402, { 'content-type': 'text/html' }); return res.end(payPage(s, 'Your card has insufficient funds.')) }
      if (s.payment_status === 'paid') { s._attempts.push('second_pay_blocked'); res.writeHead(409, { 'content-type': 'text/html' }); return res.end('This checkout session is already paid.') }
      const state = (f.get('state') || '').toUpperCase(), rate = s._params.automatic_tax?.enabled ? (TAX[state] || 0) : 0
      const tax = Math.round(s.amount_subtotal * rate)
      Object.assign(s, { payment_status: 'paid', status: 'complete', amount_total: s.amount_subtotal + tax, total_details: { amount_tax: tax }, customer_details: { email: f.get('email'), address: { state, country: 'US' } } })
      s._attempts.push('paid')
      await fireWebhook(s)   // Stripe would send this
      res.writeHead(303, { location: s._params.success_url.replace('{CHECKOUT_SESSION_ID}', s.id) }); return res.end()
    }
    // Fake Supabase signed URL → real backup PDF bytes
    const sm = u.pathname.match(/^\/storage\/v1\/object\/sign\/cookbooks\/(.+)$/)
    if (sm) {
      const path = decodeURIComponent(sm[1]), exp = Number(u.searchParams.get('exp')), sig = u.searchParams.get('sig')
      if (!BUCKET_FILES[path] || sig !== sign(path, exp)) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"InvalidSignature"}') }
      if (Math.floor(now() / 1000) > exp) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"InvalidJWT","message":"exp claim timestamp check failed"}') }
      const file = `${PDF_DIR}/${BUCKET_FILES[path]}`
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': statSync(file).size, 'content-disposition': `attachment; filename="${u.searchParams.get('dl')}"` })
      return createReadStream(file).pipe(res)
    }
    // Public bucket URL must never work (private bucket)
    if (u.pathname.startsWith('/storage/v1/object/public/cookbooks/')) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"Bucket not found"}') }
    // QA controls
    if (u.pathname === '/__qa/state') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ orders: db.cookbook_orders, mails: mails.map(({ html, ...m }) => m), touched: [...touched], sessions: Object.values(sessions).map(s => ({ id: s.id, book: s.metadata.book, status: s.payment_status, total: s.amount_total, tax: s.total_details.amount_tax, attempts: s._attempts })), clockOffset }, null, 1)) }
    if (u.pathname === '/__qa/mail') { const i = Number(u.searchParams.get('i') ?? mails.length - 1); res.writeHead(200, { 'content-type': 'text/html' }); return res.end(mails[i]?.html || 'no mail') }
    if (u.pathname === '/__qa/advance') { clockOffset += Number(u.searchParams.get('seconds') || 0); res.writeHead(200); return res.end(String(clockOffset)) }
    if (u.pathname === '/__qa/replay-webhooks') { const out = []; for (const p of webhookPayloads) out.push(await deliver(p)); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(out)) }
    if (u.pathname === '/__qa/forged-webhook') { const s = Object.values(sessions)[0]; const out = await deliver(JSON.stringify({ id: 'evt_forged', type: 'checkout.session.completed', data: { object: { id: s?.id, metadata: { kind: 'cookbook', book: 'comfort-food-made-new' } } } }), 't=1,v1=deadbeef'); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(out)) }
    res.writeHead(404); res.end('not found')
  } catch (err) { console.error(err); res.writeHead(500); res.end(String(err.message)) }
})
server.listen(PORT, () => console.log(`cookbook QA harness on ${BASE} (signed URLs live ${SIGNED_URL_SECONDS}s)`))
