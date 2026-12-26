// POST /api/cookbooks/recover {email} → emails the download links for every
// cookbook bought with that address (Stripe and former Shopify orders).
// Always answers the same way, so it never reveals who has bought.
import { Resend } from 'resend'
import { createClient } from '@supabase/supabase-js'
import { applyCors } from '../_lib/usage.js'
import { rateLimit, clientIp } from '../_lib/rateLimit.js'
import { linkSecret, normEmail, isEmail, sendRecovery, resendMailer, returnBase } from '../_lib/cookbookStore.js'

export const config = { maxDuration: 10 }

const defaultAdmin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const defaultMailer = () => process.env.RESEND_API_KEY ? resendMailer(process.env.RESEND_API_KEY, Resend) : null
const SAME_ANSWER = { ok: true, message: 'If that email address has cookbook purchases, we just sent the download links to it. Check your inbox (and spam folder) in a minute.' }

export function makeHandler({ adminFor = defaultAdmin, mailerFor = defaultMailer, env = process.env } = {}) {
  return async function handler(req, res) {
    applyCors(req, res)
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'OPTIONS') return res.status(200).end()
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const email = normEmail(req.body?.email)
    if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' })
    if (!rateLimit(`cbrc:${clientIp(req)}`, 5) || !rateLimit(`cbrce:${email}`, 3, 3600_000)) {
      return res.status(429).json({ error: 'Too many requests. Please wait a little and try again.' })
    }
    const secret = linkSecret(env)
    const mailer = mailerFor()
    if (!secret || !mailer) { console.error('[cookbooks] recovery not configured'); return res.status(503).json({ error: 'This is not available right now. Please email admin@old2new.app.' }) }
    try {
      await sendRecovery(adminFor(), mailer, secret, email, returnBase(req.headers.origin, env))
    } catch (err) {
      console.error('[cookbooks] recovery failed:', err.message)
      return res.status(500).json({ error: 'Something went wrong. Please try again or email admin@old2new.app.' })
    }
    return res.json(SAME_ANSWER)
  }
}

export default makeHandler()
