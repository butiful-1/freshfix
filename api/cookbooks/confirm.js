// GET /api/cookbooks/confirm?session_id=cs_... → the thank-you page.
// Asks Stripe whether that checkout was paid; if so records the order (once),
// sends the download email (once) and returns the download link. The webhook
// does the same thing, so delivery works even if the buyer closes the tab.
import Stripe from 'stripe'
import { Resend } from 'resend'
import { createClient } from '@supabase/supabase-js'
import { applyCors } from '../_lib/usage.js'
import { rateLimit, clientIp } from '../_lib/rateLimit.js'
import {
  cookbookStripeKey, linkSecret, verifySession, recordStripeOrder, sendPurchaseEmailOnce,
  libraryFor, resendMailer, returnBase,
} from '../_lib/cookbookStore.js'

export const config = { maxDuration: 15 }

const defaultAdmin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const defaultMailer = () => process.env.RESEND_API_KEY ? resendMailer(process.env.RESEND_API_KEY, Resend) : null

export function makeHandler({ stripeFor = (key) => new Stripe(key), adminFor = defaultAdmin, mailerFor = defaultMailer, env = process.env } = {}) {
  return async function handler(req, res) {
    applyCors(req, res, 'GET, OPTIONS')
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'OPTIONS') return res.status(200).end()
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
    if (!rateLimit(`cbcf:${clientIp(req)}`, 30)) return res.status(429).json({ error: 'Too many requests.' })

    const sessionId = String(req.query?.session_id || '')
    if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)) return res.status(400).json({ error: 'Invalid order reference.' })

    const cfg = cookbookStripeKey(env)
    const secret = linkSecret(env)
    if (cfg.error || !secret) { console.error('[cookbooks] confirm not configured'); return res.status(503).json({ error: 'Downloads are not available right now. Your receipt email has your order details; please try again shortly.' }) }

    let session
    try { session = await stripeFor(cfg.key).checkout.sessions.retrieve(sessionId) }
    catch (err) { return res.status(404).json({ error: 'Order not found.' }) }

    const v = verifySession(session)
    if (!v.ok) {
      if (v.reason === 'unpaid') return res.status(202).json({ status: 'pending' })
      console.warn(`[cookbooks] confirm refused ${sessionId.slice(0, 12)}…: ${v.reason}`)
      return res.status(404).json({ error: 'Order not found.' })
    }

    try {
      const admin = adminFor()
      const { order, token } = await recordStripeOrder(admin, secret, session, v)
      const mailer = mailerFor()
      let emailed = false
      if (mailer) {
        try { emailed = (await sendPurchaseEmailOnce(admin, mailer, order, token, returnBase(req.headers.origin, env))).sent || !!order.email_sent_at }
        catch (err) { console.error('[cookbooks] purchase email failed:', err.message) }
      }
      return res.json({ status: 'paid', token, books: libraryFor(order), email: order.email, emailed })
    } catch (err) {
      console.error('[cookbooks] confirm failed:', err.message)
      return res.status(500).json({ error: 'We could not prepare your download yet. Please refresh in a moment.' })
    }
  }
}

export default makeHandler()
