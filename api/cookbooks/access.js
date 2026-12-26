// /api/cookbooks/access — the buyer's download page.
//   GET  ?t=<token>            → {books} in that order
//   POST {t, book}             → {url}: a signed link to the PDF, valid 10 minutes
import { createClient } from '@supabase/supabase-js'
import { applyCors } from '../_lib/usage.js'
import { rateLimit, clientIp } from '../_lib/rateLimit.js'
import { findOrderByToken, libraryFor, signedDownload } from '../_lib/cookbookStore.js'

export const config = { maxDuration: 10 }

const defaultAdmin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

export function makeHandler({ adminFor = defaultAdmin } = {}) {
  return async function handler(req, res) {
    applyCors(req, res, 'GET, POST, OPTIONS')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (req.method === 'OPTIONS') return res.status(200).end()
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    if (!rateLimit(`cbac:${clientIp(req)}`, 30)) return res.status(429).json({ error: 'Too many requests. Please wait a minute.' })

    const token = req.method === 'GET' ? req.query?.t : req.body?.t
    try {
      const admin = adminFor()
      const order = await findOrderByToken(admin, String(token || ''))
      if (!order) return res.status(404).json({ error: 'This download link is not valid. Use "Find my cookbooks" to get a new one.' })
      if (req.method === 'GET') return res.json({ books: libraryFor(order) })

      const r = await signedDownload(admin, order, String(req.body?.book || ''))
      if (r.error === 'not_in_order') return res.status(404).json({ error: 'That cookbook is not part of this order.' })
      if (r.error === 'limit') return res.status(429).json({ error: 'This link has reached its download limit. Please contact admin@old2new.app and we will help right away.' })
      if (r.error) { console.error('[cookbooks] signed url failed:', r.detail); return res.status(503).json({ error: 'The download is not available right now. Please try again shortly.' }) }
      return res.json({ url: r.url })
    } catch (err) {
      console.error('[cookbooks] access failed:', err.message)
      return res.status(500).json({ error: 'Something went wrong. Please try again.' })
    }
  }
}

export default makeHandler()
