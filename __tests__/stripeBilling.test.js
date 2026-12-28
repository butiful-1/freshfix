// Stripe checkout, return-page verification and webhook, through the real
// handlers with Stripe and Supabase replaced by in-memory fakes. No network,
// no real purchases.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Readable } from 'node:stream'
import { fakeSupabase, mockRes } from './helpers/usageFakes.js'

const ENV = { ...process.env }
const ANA = { id: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com' }
const BEN = { id: '22222222-2222-4222-8222-222222222222', email: 'ben@example.com' }
const month = new Date().toISOString().slice(0, 7)

let db, stripe
const sub = (over = {}) => ({ id: 'sub_1', status: 'active', cancel_at_period_end: false, customer: 'cus_1', metadata: { userId: ANA.id, plan: 'wellness' }, items: { data: [{ price: { id: 'price_plus' } }] }, ...over })
const session = (over = {}) => ({ id: 'cs_test_abc12345', mode: 'subscription', payment_status: 'paid', client_reference_id: ANA.id, customer: 'cus_1', customer_details: { email: ANA.email }, metadata: { plan: 'wellness', userId: ANA.id }, subscription: 'sub_1', ...over })

const call = async (route, { token, body, query, method = 'POST', headers = {} } = {}) => {
  const handler = (await import(`../api/${route}.js`)).default
  const res = mockRes()
  await handler({ method, query, body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), origin: 'https://old2new.app', ...headers } }, res)
  return res
}
const hook = async (event, { sig = 'valid' } = {}) => {
  const handler = (await import('../api/webhook.js')).default
  const req = Readable.from([Buffer.from(JSON.stringify(event))])
  req.method = 'POST'; req.headers = sig ? { 'stripe-signature': sig } : {}
  const res = mockRes()
  await handler(req, res)
  return res
}

beforeEach(() => {
  vi.resetModules()
  process.env = { ...ENV, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-test', STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_WELLNESS_PRICE_ID: 'price_plus', STRIPE_FAMILY_PRICE_ID: 'price_premium' }
  db = fakeSupabase({
    users: { 'tok-ana': ANA, 'tok-ben': BEN },
    profiles: { [ANA.id]: { plan: 'free', entitlement_source: null, swaps_used: 3, swaps_month: month }, [BEN.id]: { plan: 'free', entitlement_source: null, swaps_used: 0, swaps_month: month } },
  })
  db.state.rows = { apple_subscriptions: [], google_subscriptions: [] }
  stripe = {
    created: [], theSession: session(), theSub: sub(), liveSubs: [],
    checkout: { sessions: {
      create: vi.fn(async (args) => { stripe.created.push(args); return { url: 'https://checkout.stripe.test/pay' } }),
      retrieve: vi.fn(async (id) => { if (id !== stripe.theSession.id) throw Object.assign(new Error('No such session'), { statusCode: 404 }); return { ...stripe.theSession, subscription: stripe.theSub } }),
    } },
    subscriptions: { retrieve: vi.fn(async () => stripe.theSub), list: vi.fn(async () => ({ data: stripe.liveSubs })) },
    customers: { retrieve: vi.fn(async () => ({ id: 'cus_1', email: ANA.email })), list: vi.fn(async () => ({ data: [{ id: 'cus_1' }] })) },
    webhooks: { constructEvent: vi.fn((raw, sig, secret) => { if (sig !== 'valid' || secret !== 'whsec_test') throw new Error('No signatures found matching the expected signature'); return JSON.parse(raw.toString('utf8')) }) },
  }
  vi.doMock('@supabase/supabase-js', () => ({ createClient: () => db.client }))
  vi.doMock('stripe', () => ({ default: class { constructor() { return stripe } } }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => { process.env = ENV; vi.restoreAllMocks() })
const ana = () => db.state.profiles[ANA.id]

describe('/api/create-checkout', () => {
  it('needs a signed-in account', async () => {
    expect((await call('create-checkout', { body: { plan: 'wellness' } })).statusCode).toBe(401)
    expect((await call('create-checkout', { token: 'forged', body: { plan: 'wellness' } })).statusCode).toBe(401)
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
  })
  it('binds the checkout to the signed-in account, whatever the body claims', async () => {
    const res = await call('create-checkout', { token: 'tok-ana', body: { plan: 'wellness', userId: BEN.id, language: 'es' } })
    expect(res.body.url).toMatch(/^https:/)
    const args = stripe.created[0]
    expect(args.client_reference_id).toBe(ANA.id)
    expect(args.subscription_data.metadata).toEqual({ plan: 'wellness', userId: ANA.id })
    expect(args.line_items).toEqual([{ price: 'price_plus', quantity: 1 }])        // price chosen server-side
    expect(args.locale).toBe('es')
  })
  it('Premium is no longer sold to new customers (2027 pricing)', async () => {
    const res = await call('create-checkout', { token: 'tok-ana', body: { plan: 'family' } })
    expect(res.statusCode).toBe(400)
    expect(res.body.code).toBe('plan_unavailable')
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled()
  })
  it('works with only a token (the upgrade pop-up never sent a user id)', async () => {
    await call('create-checkout', { token: 'tok-ana', body: { plan: 'wellness', language: 'en' } })
    expect(stripe.created[0].client_reference_id).toBe(ANA.id)
  })
})

describe('/api/verify-session (returning from Stripe)', () => {
  const verify = (token, id = 'cs_test_abc12345') => call('verify-session', { method: 'GET', token, query: { sessionId: id } })

  it('grants the plan to the account that paid, and starts the new tier fresh', async () => {
    const res = await verify('tok-ana')
    expect(res.body).toMatchObject({ plan: 'wellness', status: 'paid', active: true })
    expect(ana()).toMatchObject({ plan: 'wellness', entitlement_source: 'stripe', swaps_used: 0 })
    expect(res.body.email).toBeUndefined()                      // no customer details returned
  })
  it('reopening the same link later does not reset usage', async () => {
    await verify('tok-ana')
    ana().swaps_used = 17
    await verify('tok-ana'); await verify('tok-ana')
    expect(ana()).toMatchObject({ plan: 'wellness', swaps_used: 17 })
  })
  it('needs a sign-in and refuses someone else\'s checkout', async () => {
    expect((await verify(null)).statusCode).toBe(401)
    const res = await verify('tok-ben')
    expect(res.statusCode).toBe(403)
    expect(db.state.profiles[BEN.id].plan).toBe('free')
    expect(ana().plan).toBe('free')
  })
  it('after the subscription has ended, the old link restores nothing', async () => {
    stripe.theSub = sub({ status: 'canceled' })
    ana().swaps_used = 5
    const res = await verify('tok-ana')
    expect(res.body).toMatchObject({ plan: null, active: false })
    expect(ana()).toMatchObject({ plan: 'free', swaps_used: 5 })
  })
  it('a customer who turned off renewal keeps access until the paid period ends', async () => {
    stripe.theSub = sub({ cancel_at_period_end: true })
    const res = await verify('tok-ana')
    expect(res.body).toMatchObject({ plan: 'wellness', active: true, renews: false })
    expect(ana().plan).toBe('wellness')
  })
  it('after the price change, subscriptions on earlier prices keep their plan (STRIPE_LEGACY_PRICE_IDS)', async () => {
    process.env.STRIPE_WELLNESS_PRICE_ID = 'price_member_799'
    process.env.STRIPE_LEGACY_PRICE_IDS = 'price_plus:wellness, price_old_premium:family, junk, price_x:notaplan'
    stripe.theSub = sub({ metadata: {}, items: { data: [{ price: { id: 'price_plus' } }] } })
    await verify('tok-ana')
    expect(ana().plan).toBe('wellness')
    stripe.theSub = sub({ metadata: {}, items: { data: [{ price: { id: 'price_old_premium' } }] } })
    await verify('tok-ana')
    expect(ana().plan).toBe('family')
    const { stripePriceToPlanMap } = await import('../api/_lib/entitlement.js')
    expect(stripePriceToPlanMap(process.env)).toEqual({ price_plus: 'wellness', price_old_premium: 'family', price_member_799: 'wellness', price_premium: 'family' })
  })
  it('the plan comes from the subscription price, not from metadata the browser could influence', async () => {
    stripe.theSession = session({ metadata: { plan: 'family' } })
    await verify('tok-ana')
    expect(ana().plan).toBe('wellness')
  })
  it('older checkouts without an account id are matched on the paying email only', async () => {
    stripe.theSession = session({ client_reference_id: null, metadata: { plan: 'wellness' } })
    expect((await verify('tok-ben')).statusCode).toBe(403)
    expect((await verify('tok-ana')).body.plan).toBe('wellness')
  })
  it('an unpaid checkout, an unknown id and a malformed id grant nothing', async () => {
    stripe.theSession = session({ payment_status: 'unpaid' })
    expect((await verify('tok-ana')).body.active).toBe(false)
    expect((await verify('tok-ana', 'cs_test_doesnotexist')).statusCode).toBe(404)
    expect((await verify('tok-ana', '../../etc')).statusCode).toBe(400)
    expect(ana().plan).toBe('free')
  })
  it('never lowers a higher plan from another store, and leaves hand-granted accounts alone', async () => {
    db.state.rows.apple_subscriptions = [{ user_id: ANA.id, plan: 'family', status: 'subscribed', expires_at: new Date(Date.now() + 864e5).toISOString() }]
    ana().plan = 'family'; ana().entitlement_source = 'apple'
    await verify('tok-ana')
    expect(ana()).toMatchObject({ plan: 'family', entitlement_source: 'apple' })
    ana().entitlement_source = 'manual'; db.state.rows.apple_subscriptions = []
    await verify('tok-ana')
    expect(ana()).toMatchObject({ plan: 'family', entitlement_source: 'manual' })
  })
})

describe('/api/webhook', () => {
  const completed = (over = {}) => ({ id: 'evt_1', type: 'checkout.session.completed', data: { object: session(over) } })
  const deleted = (over = {}) => ({ id: 'evt_2', type: 'customer.subscription.deleted', data: { object: sub({ status: 'canceled', ...over }) } })

  it('refuses everything when the signing secret is missing', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET
    const res = await hook(completed())
    expect(res.statusCode).toBe(503)
    expect(ana().plan).toBe('free')
    expect(stripe.webhooks.constructEvent).not.toHaveBeenCalled()
  })
  it('rejects a missing or wrong signature', async () => {
    expect((await hook(completed(), { sig: null })).statusCode).toBe(400)
    expect((await hook(completed(), { sig: 'forged' })).statusCode).toBe(400)
    expect(ana().plan).toBe('free')
  })
  it('a signed checkout event grants the plan once; a duplicate changes nothing and resets nothing', async () => {
    expect((await hook(completed())).body).toEqual({ received: true })
    expect(ana()).toMatchObject({ plan: 'wellness', entitlement_source: 'stripe', swaps_used: 0 })
    ana().swaps_used = 9
    await hook(completed()); await hook(completed())
    expect(ana()).toMatchObject({ plan: 'wellness', swaps_used: 9 })
  })
  it('a replayed old checkout event cannot restore a cancelled plan', async () => {
    stripe.theSub = sub({ status: 'canceled' })
    const res = await hook(completed())
    expect(res.statusCode).toBe(200)
    expect(ana().plan).toBe('free')
  })
  it('turning off renewal changes nothing; the end of the paid period removes the plan', async () => {
    await hook(completed())
    stripe.theSub = sub({ cancel_at_period_end: true })
    await hook({ id: 'evt_3', type: 'customer.subscription.updated', data: { object: stripe.theSub } })
    expect(ana().plan).toBe('wellness')
    await hook(deleted())
    expect(ana()).toMatchObject({ plan: 'free', entitlement_source: null })
  })
  it('an ended Stripe subscription never removes a live Apple or second Stripe subscription', async () => {
    await hook(completed())
    db.state.rows.apple_subscriptions = [{ user_id: ANA.id, plan: 'wellness', status: 'subscribed', expires_at: new Date(Date.now() + 864e5).toISOString() }]
    await hook(deleted())
    expect(ana()).toMatchObject({ plan: 'wellness', entitlement_source: 'apple' })
    db.state.rows.apple_subscriptions = []; ana().entitlement_source = 'stripe'
    stripe.liveSubs = [{ items: { data: [{ price: { id: 'price_premium' } }] } }]
    await hook(deleted())
    expect(ana()).toMatchObject({ plan: 'family', entitlement_source: 'stripe' })
  })
  it('older subscriptions are matched by email even when there are more than 50 accounts', async () => {
    for (let i = 0; i < 1300; i++) db.state.users[`filler-${i}`] = { id: `f${i}`, email: `f${i}@example.com` }
    delete db.state.users['tok-ana']; db.state.users['tok-ana'] = ANA            // now last, on the second page
    ana().plan = 'wellness'; ana().entitlement_source = 'stripe'
    await hook(deleted({ metadata: {} }))
    expect(ana().plan).toBe('free')
  })
  it('a checkout from before the fix (no account id) is still matched to its buyer by email', async () => {
    stripe.theSub = sub({ metadata: {} })
    await hook(completed({ client_reference_id: null, metadata: { plan: 'wellness' } }))
    expect(ana().plan).toBe('wellness')
  })
  it('answers 500 when it could not apply an event, so Stripe retries it', async () => {
    stripe.subscriptions.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'))
    expect((await hook(completed())).statusCode).toBe(500)
    expect((await hook(completed())).statusCode).toBe(200)
    expect(ana().plan).toBe('wellness')
  })
  it('logs no email addresses or full ids', async () => {
    await hook(completed()); await hook(deleted())
    const logged = [...console.log.mock.calls, ...console.error.mock.calls].flat().join(' ')
    expect(logged).not.toContain(ANA.email)
    expect(logged).not.toContain(ANA.id)
  })
})
