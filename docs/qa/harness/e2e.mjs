// End-to-end QA against the local harness (real handlers, stand-in services).
// Prints PASS/FAIL per check and writes results.json.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const H = 'http://localhost:3201', SITE = 'http://localhost:5174'
const PDF_DIR = '/Users/kimwallace/old2new-cookbooks-store/backups/2026-12-26-migration/pdfs'
const BACKUP = {
  'comfort-food-made-new': 'Comfort_Food_Made_New.pdf',
  'high-protein-made-simple': 'High_Protein_Made_Simple_Old2New_Cookbooks_REPLACEMENT.pdf',
  'diabetic-friendly-favorites': 'Old2New_Diabetic_Friendly_Favorites_FINAL_web-compressed.pdf',
  'glp-1-friendly-favorites': 'GLP-1-Friendly-Favorites-Old2New-Cookbook.pdf',
  'mediterranean-made-easy': 'Mediterranean Made Easy.pdf',
}
const sha = (b) => createHash('sha256').update(b).digest('hex')
const results = []
let ipN = 1
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }
const api = async (path, { method = 'GET', body, ip } = {}) => {
  const r = await fetch(H + path, { method, headers: { 'content-type': 'application/json', origin: SITE, 'x-qa-ip': ip || `10.1.0.${ipN++ % 250}` }, body: body ? JSON.stringify(body) : undefined })
  let j = {}; try { j = await r.json() } catch {}
  return { status: r.status, body: j }
}
const pay = async (url, form) => fetch(url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) })
const state = async () => (await fetch(H + '/__qa/state')).json()
const sessionIdFrom = (loc) => new URL(loc).searchParams.get('session_id')

// ── 1. Buy all five books ────────────────────────────────────────────────────
const bought = {}
const books = Object.keys(BACKUP)
for (const [i, book] of books.entries()) {
  const st = i % 2 === 0 ? 'AZ' : 'NY'
  const email = i === 4 ? 'Repeat.Buyer@Example.com' : `buyer${i + 1}.qa@example.com`
  const co = await api('/api/cookbooks/checkout', { method: 'POST', body: { book, price: 1, language: i === 3 ? 'es' : 'en' } })
  check(`${book}: checkout created`, co.status === 200 && co.body.url, co.body.url ? '' : JSON.stringify(co.body))
  const page = await (await fetch(co.body.url)).text()
  check(`${book}: checkout price is $12.99 (browser's "price: 1" ignored)`, page.includes('<b id=price>$12.99</b>'))
  check(`${book}: Stripe Tax on, e-book tax code, tax added on top`, page.includes('tax automatic') && page.includes('txcd_10302000') && page.includes('behavior exclusive'))
  const r = await pay(co.body.url, { action: 'pay', email, state: st, card: '4242424242424242' })
  check(`${book}: paid with test card → back to thank-you page`, r.status === 303 && r.headers.get('location').startsWith(`${SITE}/cookbooks/thank-you?session_id=cs_test_`))
  const sid = sessionIdFrom(r.headers.get('location'))
  const cf = await api(`/api/cookbooks/confirm?session_id=${sid}`)
  check(`${book}: payment verified with Stripe's copy, order recorded`, cf.status === 200 && cf.body.status === 'paid' && cf.body.books?.[0]?.slug === book && cf.body.token?.length === 43)
  const s = (await state()).sessions.find(x => x.id === sid)
  const wantTax = st === 'AZ' ? Math.round(1299 * 0.086) : 0
  check(`${book}: sales tax ${st} = $${(wantTax / 100).toFixed(2)}, total $${((1299 + wantTax) / 100).toFixed(2)}`, s.tax === wantTax && s.total === 1299 + wantTax)
  bought[book] = { sid, token: cf.body.token, email: email.toLowerCase(), checkoutUrl: co.body.url }
}

// ── 2. Downloads: byte-for-byte against the verified backups ────────────────
for (const book of books) {
  const { token } = bought[book]
  const lib = await api(`/api/cookbooks/access?t=${token}`)
  check(`${book}: download page lists the book`, lib.status === 200 && lib.body.books.map(b => b.slug).join() === book)
  const dl = await api('/api/cookbooks/access', { method: 'POST', body: { t: token, book } })
  const f = await fetch(dl.body.url)
  const bytes = Buffer.from(await f.arrayBuffer())
  const want = readFileSync(`${PDF_DIR}/${BACKUP[book]}`)
  check(`${book}: downloaded PDF identical to backup (${(bytes.length / 1e6).toFixed(1)} MB, SHA-256 match)`, f.status === 200 && sha(bytes) === sha(want), sha(bytes).slice(0, 12))
  check(`${book}: friendly file name`, /filename=".*Old2New - .*\.pdf"/.test(f.headers.get('content-disposition') || '') || f.headers.get('content-disposition')?.includes('Old2New'))
}

// ── 3. Emails ────────────────────────────────────────────────────────────────
let st1 = await state()
check('one confirmation email per order (5 orders → 5 emails)', st1.mails.length === 5 && st1.orders.length === 5, `${st1.mails.length} emails, ${st1.orders.length} orders`)
for (const book of books) {
  const m = st1.mails.find(x => x.to === bought[book].email)
  // Stripe's webhook usually arrives first; its links always use the public site address.
  const ok = m && m.from === 'Old2New Cookbooks <cookbooks@old2new.app>' && m.replyTo === 'admin@old2new.app' &&
    (m.text.includes(`https://old2new.app/cookbooks/download?t=${bought[book].token}`) || m.text.includes(`${SITE}/cookbooks/download?t=${bought[book].token}`)) &&
    m.subject.includes('Your cookbook is ready')
  check(`${book}: email to buyer from cookbooks@old2new.app with that order's download link`, ok)
}
check('emails stored lower-case (Repeat.Buyer@Example.com → repeat.buyer@example.com)', st1.orders.some(o => o.email === 'repeat.buyer@example.com'))
check('download tokens are never stored (only their hashes)', books.every(b => !JSON.stringify(st1.orders).includes(bought[b].token)))
check('only the cookbook_orders table was touched (no profiles, plans, usage)', st1.touched.join() === 'cookbook_orders', st1.touched.join())

// ── 4. Duplicate-payment protection ─────────────────────────────────────────
const b0 = books[0]
const again = await api(`/api/cookbooks/confirm?session_id=${bought[b0].sid}`)
check('refreshing the thank-you page reuses the same order and link', again.body.token === bought[b0].token)
const replays = await (await fetch(H + '/__qa/replay-webhooks')).json()
check('every Stripe webhook replayed → accepted, nothing duplicated', replays.every(r => r.status === 200))
const st2 = await state()
check('after replays: still 5 orders and 5 emails', st2.orders.length === 5 && st2.mails.length === 5)
const repay = await pay(bought[b0].checkoutUrl, { action: 'pay', email: 'x@example.com', state: 'AZ', card: '4242424242424242' })
check('a paid checkout cannot be paid a second time', repay.status === 409)
const forged = await (await fetch(H + '/__qa/forged-webhook')).json()
check('forged (unsigned) webhook rejected', forged.status === 400)

// ── 5. Failed and canceled payments ─────────────────────────────────────────
for (const [label, card] of [['declined card', '4000000000000002'], ['insufficient funds', '4000000000009995']]) {
  const co = await api('/api/cookbooks/checkout', { method: 'POST', body: { book: 'high-protein-made-simple' } })
  const r = await pay(co.body.url, { action: 'pay', email: 'fail.qa@example.com', state: 'AZ', card })
  const sid = new URL(co.body.url).pathname.split('/').pop()
  const cf = await api(`/api/cookbooks/confirm?session_id=${sid}`)
  check(`${label}: payment refused, buyer stays on checkout, no order, no download`, r.status === 402 && cf.status === 202 && cf.body.status === 'pending' && !cf.body.token)
}
{
  const co = await api('/api/cookbooks/checkout', { method: 'POST', body: { book: 'glp-1-friendly-favorites' } })
  const r = await pay(co.body.url, { action: 'cancel' })
  check('canceled checkout returns to the cookbook page', r.status === 303 && r.headers.get('location') === `${SITE}/cookbooks/glp-1-friendly-favorites`)
  const sid = new URL(co.body.url).pathname.split('/').pop()
  const cf = await api(`/api/cookbooks/confirm?session_id=${sid}`)
  check('canceled checkout gives no order and no download', cf.status === 202 && !cf.body.token)
}
const st3 = await state()
check('failed/canceled attempts created no orders and sent no emails', st3.orders.length === 5 && st3.mails.length === 5)

// ── 6. Expiring links and unauthorized access ───────────────────────────────
const b1 = books[1]
const fresh = await api('/api/cookbooks/access', { method: 'POST', body: { t: bought[b1].token, book: b1 } })
check('fresh signed link works', (await fetch(fresh.body.url, { method: 'HEAD' })).status === 200)
await fetch(H + '/__qa/advance?seconds=601')
const expired = await fetch(fresh.body.url)
check('signed link refused after 10 minutes', expired.status === 400, (await expired.text()).slice(0, 60))
const renewed = await api('/api/cookbooks/access', { method: 'POST', body: { t: bought[b1].token, book: b1 } })
check('the buyer\'s download link simply issues a new 10-minute link', (await fetch(renewed.body.url, { method: 'HEAD' })).status === 200)
const tampered = bought[b1].token.slice(0, -2) + (bought[b1].token.endsWith('AA') ? 'BB' : 'AA')
check('tampered download link refused', (await api(`/api/cookbooks/access?t=${tampered}`)).status === 404)
check('made-up download link refused', (await api(`/api/cookbooks/access?t=${'A'.repeat(43)}`)).status === 404)
check('a buyer cannot download a book they did not buy', (await api('/api/cookbooks/access', { method: 'POST', body: { t: bought[b1].token, book: books[0] } })).status === 404)
const badSig = fresh.body.url.replace(/sig=[0-9a-f]+/, 'sig=' + '0'.repeat(64))
check('signed link with a forged signature refused', (await fetch(badSig)).status === 400)
check('public bucket address refused (bucket is private)', (await fetch(`${H}/storage/v1/object/public/cookbooks/comfort-food-made-new.pdf`)).status === 400)
check('made-up checkout id gets nothing', (await api(`/api/cookbooks/confirm?session_id=cs_test_${'z'.repeat(40)}`)).status === 404)
check('malformed checkout id rejected', (await api('/api/cookbooks/confirm?session_id=../../etc')).status === 400)
check('unknown book cannot be bought', (await api('/api/cookbooks/checkout', { method: 'POST', body: { book: 'free-book' } })).status === 400)

// ── 7. Find My Cookbooks (recovery) ─────────────────────────────────────────
const before = (await state()).mails.length
const rec = await api('/api/cookbooks/recover', { method: 'POST', body: { email: '  REPEAT.buyer@example.com ' } })
const stranger = await api('/api/cookbooks/recover', { method: 'POST', body: { email: 'never.bought@example.com' } })
const st4 = await state()
check('recovery: same answer for buyers and strangers (reveals nothing)', rec.status === 200 && JSON.stringify(rec.body) === JSON.stringify(stranger.body))
const recMail = st4.mails[st4.mails.length - 1]
check('recovery: exactly one email, only to the buyer', st4.mails.length === before + 1 && recMail.to === 'repeat.buyer@example.com' && recMail.subject === 'Your Old2New cookbook downloads')
const recLink = recMail.text.match(/download\?t=([A-Za-z0-9_-]{43})/)?.[1]
const recLib = await api(`/api/cookbooks/access?t=${recLink}`)
check('recovery: emailed link opens that buyer\'s cookbook', recLib.status === 200 && recLib.body.books[0].slug === books[4])
check('recovery: invalid email rejected', (await api('/api/cookbooks/recover', { method: 'POST', body: { email: 'nope' } })).status === 400)
const burst = []
for (let i = 0; i < 4; i++) burst.push((await api('/api/cookbooks/recover', { method: 'POST', body: { email: 'flood.qa@example.com' } })).status)
check('recovery: repeated requests for one address are limited', burst.slice(0, 3).every(s => s === 200) && burst[3] === 429, burst.join(','))

// ── Summary ──────────────────────────────────────────────────────────────────
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ at: new Date().toISOString(), passed: results.length - failed.length, total: results.length, results }, null, 1))
process.exit(failed.length ? 1 : 0)
