// POST /api/cookbooks/webhook — Stripe events for WEBSITE COOKBOOK purchases only.
// Its own Stripe webhook destination and signing secret
// (COOKBOOK_STRIPE_WEBHOOK_SECRET); the subscription webhook (api/webhook.js)
// is separate and unchanged. Reads checkout.session.completed /
// async_payment_succeeded for sessions with metadata.kind = "cookbook", then
// re-reads the session from Stripe before recording the order and emailing.
import Stripe from 'stripe'
import { Resend } from 'resend'
import { createClient } from '@supabase/supabase-js'
import {
  cookbookStripeKey, linkSecret, verifySession, recordStripeOrder, sendPurchaseEmailOnce, resendMailer,
} from '../_lib/cookbookStore.js'

export const config = { maxDuration: 15 }

async function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

const defaultAdmin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const defaultMailer = () => process.env.RESEND_API_KEY ? resendMailer(process.env.RESEND_API_KEY, Resend) : null

export function makeHandler({ stripeFor = (key) => new Stripe(key), adminFor = defaultAdmin, mailerFor = defaultMailer, env = process.env, rawBody = getRawBody } = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') return res.status(405).end()
    const whsec = env.COOKBOOK_STRIPE_WEBHOOK_SECRET
    const cfg = cookbookStripeKey(env)
    const secret = linkSecret(env)
    if (!whsec || cfg.error || !secret) {
      console.error('[cookbooks-webhook] REFUSED: not configured')
      return res.status(503).json({ error: 'Webhook is not configured' })
    }
    const stripe = stripeFor(cfg.key)
    let event
    try {
      const sig = req.headers['stripe-signature']
      if (!sig) throw new Error('missing stripe-signature header')
      event = stripe.webhooks.constructEvent(await rawBody(req), sig, whsec)
    } catch (err) {
      console.error('[cookbooks-webhook] signature error:', err.message)
      return res.status(400).json({ error: 'Invalid signature' })
    }

    if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) return res.json({ received: true, ignored: true })
    const obj = event.data?.object
    if (obj?.metadata?.kind !== 'cookbook') return res.json({ received: true, ignored: true })

    try {
      const session = await stripe.checkout.sessions.retrieve(obj.id)
      const v = verifySession(session)
      if (!v.ok) { console.log(`[cookbooks-webhook] ${obj.id.slice(0, 12)}… not fulfilled: ${v.reason}`); return res.json({ received: true }) }
      const admin = adminFor()
      const { order, token, created } = await recordStripeOrder(admin, secret, session, v)
      const mailer = mailerFor()
      if (mailer) await sendPurchaseEmailOnce(admin, mailer, order, token)
      console.log(`[cookbooks-webhook] order ${order.id.slice(0, 8)}… ${created ? 'recorded' : 'already recorded'} (${v.book.slug})`)
      return res.json({ received: true })
    } catch (err) {
      console.error('[cookbooks-webhook] processing failed:', err.message)
      return res.status(500).json({ error: 'Processing failed' })   // Stripe retries
    }
  }
}

export default makeHandler()
