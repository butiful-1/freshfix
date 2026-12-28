import Stripe from 'stripe'
import { identify, applyCors } from './_lib/usage.js'

export const config = {maxDuration: 10}

const RETURN_ORIGINS = [
  'https://old2new.app',
  'https://www.old2new.app',
  'http://localhost:5174',
  'http://localhost:5173',
  'http://localhost:4173',
]

// 2027 pricing: Old2New Membership ('wellness') is the only plan sold to new
// customers. Premium ('family') stays recognised for existing subscribers
// (api/_lib/entitlement.js) but can no longer be bought.
export const SELLABLE_PLANS = ['wellness']

export default async function handler(req, res) {
  applyCors(req, res)

  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({error: 'Method not allowed'})

  const {plan, language} = req.body || {}
  if (!SELLABLE_PLANS.includes(plan)) {
    return res.status(400).json({error: 'That plan is not available. Please choose Old2New Membership.', code: 'plan_unavailable'})
  }

  // The account that pays is the account that is signed in — taken from the
  // session token, never from a user id in the request body.
  const who = await identify(req)
  if (who.error) return res.status(who.error.status).json(who.error.body)
  if (!who.user) return res.status(401).json({error: 'Please sign in to subscribe.', code: 'auth_required'})
  const user = who.user

  const priceId = process.env.STRIPE_WELLNESS_PRICE_ID
  if (!priceId || !process.env.STRIPE_SECRET_KEY) {
    console.error(`Stripe checkout is not configured for plan "${plan}"`)
    return res.status(500).json({error: 'Checkout is not available right now. Please try again later.'})
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
  const origin = req.headers.origin
  const baseUrl = RETURN_ORIGINS.includes(origin) ? origin : 'https://old2new.app'

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{price: priceId, quantity: 1}],
      success_url: `${baseUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/cancel`,
      // Stripe Checkout page language follows the app language.
      locale: language === 'es' ? 'es' : 'en',
      client_reference_id: user.id,
      ...(user.email ? {customer_email: user.email} : {}),
      metadata: {plan, userId: user.id},
      // Copied onto the subscription so later events (renewal, cancellation)
      // can be matched to this account without an email lookup.
      subscription_data: {metadata: {plan, userId: user.id}},
    })
    return res.json({url: session.url})
  } catch (err) {
    console.error('Stripe checkout error:', err.message)
    return res.status(500).json({error: 'Checkout could not be started. Please try again.'})
  }
}
