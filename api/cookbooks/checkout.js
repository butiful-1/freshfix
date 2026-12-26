// POST /api/cookbooks/checkout {book, language} → {url} of a Stripe Checkout page.
// No sign-in and no app subscription needed. The price comes from the catalog.
import Stripe from 'stripe'
import { applyCors } from '../_lib/usage.js'
import { rateLimit, clientIp } from '../_lib/rateLimit.js'
import { getCookbook } from '../../src/data/cookbooks.js'
import { cookbookStripeKey, checkoutParams, returnBase, stripeTaxOn } from '../_lib/cookbookStore.js'

export const config = { maxDuration: 10 }

export function makeHandler({ stripeFor = (key) => new Stripe(key), env = process.env } = {}) {
  return async function handler(req, res) {
    applyCors(req, res)
    if (req.method === 'OPTIONS') return res.status(200).end()
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    if (!rateLimit(`cbco:${clientIp(req)}`, 15)) return res.status(429).json({ error: 'Too many requests. Please wait a minute.' })

    const book = getCookbook(String(req.body?.book || ''))
    if (!book) return res.status(400).json({ error: 'Unknown cookbook.' })

    const cfg = cookbookStripeKey(env)
    if (cfg.error) {
      console.error(`[cookbooks] checkout unavailable: ${cfg.error}`)
      return res.status(503).json({ error: 'Checkout is not available right now. Please try again later.' })
    }
    try {
      const session = await stripeFor(cfg.key).checkout.sessions.create(
        checkoutParams(book, { base: returnBase(req.headers.origin, env), language: req.body?.language, tax: stripeTaxOn(env) }))
      return res.json({ url: session.url })
    } catch (err) {
      console.error('[cookbooks] checkout error:', err.message)
      return res.status(500).json({ error: 'Checkout could not be started. Please try again.' })
    }
  }
}

export default makeHandler()
