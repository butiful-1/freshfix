// GET /api/public-recipe?id=<link id>
// The public recipe page (no sign-in) reads a shared recipe here. Returns only
// display fields (src/publicRecipe.js). One recipe per request, by its
// unguessable link id; there is no way to list or search shared recipes.
import { loadPublicRecipe, isShareId } from '../src/publicRecipe.js'
import { rateLimit, clientIp } from './_lib/rateLimit.js'

export function corsPublic(res) {
  // Public, read-only, no credentials: safe for any origin (the native app's
  // WebView origin is capacitor://localhost).
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

export default async function handler(req, res, { env = process.env, fetchImpl = fetch } = {}) {
  corsPublic(res)
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  // A revoked link must stop working quickly, so nothing is cached for long.
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30')
  res.setHeader('X-Robots-Tag', 'noindex')

  if (!rateLimit(`public-recipe:${clientIp(req)}`, 60)) {
    return res.status(429).json({ error: 'Too many requests. Please try again in a minute.' })
  }

  const id = typeof req.query?.id === 'string' ? req.query.id : ''
  if (!isShareId(id)) return res.status(404).json({ error: 'not_found' })

  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return res.status(503).json({ error: 'not_configured' })

  const recipe = await loadPublicRecipe(id, { url, key, fetchImpl })
  if (!recipe) return res.status(404).json({ error: 'not_found' })
  return res.status(200).json({ id, recipe })
}
