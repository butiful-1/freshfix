// POST /api/webhook — Stripe events. Every event must carry a valid Stripe
// signature; if the signing secret is not configured the endpoint refuses to
// process anything (it never trusts an unsigned body).
//
// Grants and removals are decided from Stripe's CURRENT state, not from the
// event alone, so a duplicate or replayed event can neither restore a
// cancelled plan nor reset usage. A processing failure answers 500 so Stripe
// retries the event later; handling is idempotent.
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import {
  grantStripePlan, endStripePlan, findUserIdByEmail, planForSubscription, subscriptionIsLive,
} from './_lib/stripeEntitlement.js'

export const config = {maxDuration: 10}

async function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function getSupabase() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {auth: {persistSession: false}})
}

const short = (id) => (id ? `${String(id).slice(0, 8)}…` : 'none')

async function customerEmail(stripe, customerId) {
  if (!customerId) return null
  const customer = await stripe.customers.retrieve(customerId)
  return customer?.deleted ? null : (customer?.email || null)
}

// The account a subscription belongs to: the id written at checkout, else the
// account with the customer's email (subscriptions created before that id existed).
async function accountFor(admin, stripe, { userId, customerId, email }) {
  if (userId) return { userId, email: email || null }
  const mail = email || await customerEmail(stripe, customerId)
  if (!mail) return { userId: null, email: null }
  return { userId: await findUserIdByEmail(admin, mail), email: mail }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret || !process.env.STRIPE_SECRET_KEY) {
    console.error('[webhook] REFUSED: Stripe signing secret or API key is not configured')
    return res.status(503).json({error: 'Webhook is not configured'})
  }
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)

  let event
  try {
    const rawBody = await getRawBody(req)
    const sig = req.headers['stripe-signature']
    if (!sig) throw new Error('missing stripe-signature header')
    event = stripe.webhooks.constructEvent(rawBody, sig, webhookSecret)
  } catch (err) {
    console.error('Webhook signature error:', err.message)
    return res.status(400).json({error: 'Invalid signature'})
  }

  console.log('Stripe event:', event.type, short(event.id))

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object
        if (session.mode && session.mode !== 'subscription') break
        const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id
        if (!subId) { console.log('checkout.session.completed without a subscription — ignored'); break }
        // Stripe's state now, not at the time the event was created.
        const sub = await stripe.subscriptions.retrieve(subId)
        const plan = planForSubscription(sub) || (['wellness', 'family'].includes(session.metadata?.plan) ? session.metadata.plan : null)
        if (!subscriptionIsLive(sub) || !plan) {
          console.log(`checkout.session.completed — subscription ${short(subId)} is ${sub?.status}; nothing granted`)
          break
        }
        const admin = getSupabase()
        const { userId } = await accountFor(admin, stripe, {
          userId: session.client_reference_id || session.metadata?.userId || sub.metadata?.userId,
          customerId: session.customer,
          email: session.customer_details?.email || session.customer_email,
        })
        if (!userId) { console.error(`[webhook] PAID BUT UNMATCHED: checkout ${short(session.id)} has no Old2New account`); break }
        const next = await grantStripePlan(admin, userId, plan)
        console.log(`Plan applied — user ${short(userId)}: ${next.plan} (${next.entitlement_source || 'free'})${next.changed ? '' : ' [no change]'}`)
        break
      }

      case 'customer.subscription.updated': {
        const sub = event.data.object
        console.log(`Subscription updated — ${short(sub.id)} status ${sub.status}${sub.cancel_at_period_end ? ' (ends at period end)' : ''}`)
        // Plan switches made in Stripe. Only for subscriptions that carry the
        // account id; turning off renewal changes nothing until the period ends.
        const userId = sub.metadata?.userId
        if (!userId) break
        const live = await stripe.subscriptions.retrieve(sub.id)
        const plan = planForSubscription(live)
        if (subscriptionIsLive(live) && plan) {
          const next = await grantStripePlan(getSupabase(), userId, plan)
          if (next.changed) console.log(`Plan changed — user ${short(userId)}: ${next.plan}`)
        }
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object
        const admin = getSupabase()
        const { userId, email } = await accountFor(admin, stripe, { userId: sub.metadata?.userId, customerId: sub.customer })
        if (!userId) { console.log(`Subscription ${short(sub.id)} ended but no Old2New account matches it`); break }
        // Never wipe access another live subscription (Stripe, Apple, Google) still grants.
        const mail = email || await customerEmail(stripe, sub.customer)
        const next = await endStripePlan(admin, stripe, userId, mail)
        console.log(`Stripe subscription ended — user ${short(userId)}: plan now ${next.plan} (${next.entitlement_source || 'free'})`)
        break
      }

      case 'invoice.payment_failed': {
        const inv = event.data.object
        console.log(`Payment failed — customer ${short(inv.customer)}`)
        break
      }

      default:
        console.log(`Unhandled event type: ${event.type}`)
    }
  } catch (err) {
    console.error(`[webhook] processing ${event.type} failed:`, err.message)
    return res.status(500).json({error: 'Processing failed'})
  }

  return res.json({received: true})
}
