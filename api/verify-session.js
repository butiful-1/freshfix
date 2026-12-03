// GET /api/verify-session?sessionId=cs_… — called by the page Stripe Checkout
// returns to. It confirms, for the SIGNED-IN account only, that this checkout
// was paid by that account and that its subscription is live right now, and
// then applies the plan (the webhook does the same; both are idempotent).
//
// Reopening an old link after cancelling grants nothing, and never resets usage.
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { identify, applyCors } from './_lib/usage.js'
import { grantStripePlan, planForSubscription, subscriptionIsLive } from './_lib/stripeEntitlement.js'

export const config = {maxDuration: 10}

export default async function handler(req, res) {
  applyCors(req, res, 'GET, OPTIONS')
  res.setHeader('Cache-Control', 'no-store')

  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'GET') return res.status(405).json({error: 'Method not allowed'})

  const sessionId = req.query?.sessionId
  if (typeof sessionId !== 'string' || !/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) {
    return res.status(400).json({error: 'sessionId query parameter required'})
  }

  const who = await identify(req)
  if (who.error) return res.status(who.error.status).json(who.error.body)
  if (!who.user) return res.status(401).json({error: 'Please sign in to finish activating your plan.', code: 'auth_required'})
  const user = who.user

  if (!process.env.STRIPE_SECRET_KEY || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(503).json({error: 'Plan activation is temporarily unavailable.', code: 'not_configured'})
  }
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)

  let session
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId, {expand: ['subscription']})
  } catch (err) {
    console.error('verify-session error:', err.message)
    return res.status(err.statusCode === 404 ? 404 : 502).json({error: 'We could not look up that checkout.', code: 'lookup_failed'})
  }

  // Whose checkout is this? New checkouts carry the account id. Older ones
  // (started from the upgrade pop-up before this fix) carried none, so those
  // are matched on the email the customer paid with.
  const owner = session.client_reference_id || session.metadata?.userId || null
  const paidEmail = String(session.customer_details?.email || session.customer_email || '').toLowerCase()
  const mine = owner ? owner === user.id : (!!paidEmail && paidEmail === String(user.email || '').toLowerCase())
  if (!mine) {
    return res.status(403).json({error: 'This checkout belongs to a different account.', code: 'wrong_account'})
  }

  const sub = session.subscription && typeof session.subscription === 'object' ? session.subscription : null
  const plan = planForSubscription(sub) || (['wellness', 'family'].includes(session.metadata?.plan) ? session.metadata.plan : null)
  const live = session.payment_status === 'paid' && subscriptionIsLive(sub) && !!plan

  if (!live) {
    // Paid once but no longer subscribed (cancelled and the paid period ended),
    // or never completed. Nothing is granted and nothing is reset.
    return res.json({plan: null, status: sub ? sub.status : session.payment_status, active: false})
  }

  try {
    const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {auth: {persistSession: false}})
    const next = await grantStripePlan(admin, user.id, plan)
    return res.json({
      plan: next.plan || plan,
      status: 'paid',
      active: true,
      renews: !sub.cancel_at_period_end,
    })
  } catch (e) {
    console.error('verify-session plan update error:', e.message)
    return res.status(503).json({error: 'Your payment went through, but we could not update your plan yet. It will activate shortly.', code: 'grant_pending'})
  }
}
