// /api/share — the signed-in customer's public recipe links.
//   POST   { recipe, sourceKey }        create (or reuse) the link for a recipe → { id, url }
//   GET                                  list my active links → { shares: [...] }
//   DELETE { id } | { savedRecipeId }   stop sharing (the saved recipe itself is kept)
//
// Sharing never calls a model and never touches the usage ledger, the profile
// counters or saved_recipes rows (except clearing is_shared on stop), so it
// can't use up a transformation or a saved-recipe slot.
// Only the sanitized display copy of the recipe is stored (src/publicRecipe.js).
import { createClient } from '@supabase/supabase-js'
import { identify, applyCors } from './_lib/usage.js'
import { rateLimit } from './_lib/rateLimit.js'
import { sanitizePublicRecipe, publicRecipeUrl, isShareId } from '../src/publicRecipe.js'

const SOURCE_KEY = /^[a-z]:[A-Za-z0-9._:-]{1,190}$/
export const MAX_ACTIVE_SHARES = 1000

function adminClient(env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

const tableMissing = (e) => e?.code === 'PGRST205' || e?.code === '42P01' || /recipe_shares/.test(e?.message || '') && /not find|does not exist/i.test(e?.message || '')

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body
  try { return JSON.parse(req.body || '{}') } catch { return {} }
}

export default async function handler(req, res, { env = process.env, admin = adminClient(env) } = {}) {
  applyCors(req, res, 'GET, POST, DELETE, OPTIONS')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' })
  res.setHeader('Cache-Control', 'no-store')
  if (!admin) return res.status(503).json({ error: 'This service is temporarily unavailable.', code: 'not_configured' })

  const who = await identify(req, admin)
  if (who.error) return res.status(who.error.status).json(who.error.body)
  if (!who.user) return res.status(401).json({ error: 'Please sign in to share recipes.', code: 'auth_required' })
  const userId = who.user.id

  if (!rateLimit(`share:${userId}`, 40)) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.', code: 'rate_limited' })
  }

  const unavailable = () => res.status(503).json({ error: 'Sharing is being updated. Please try again shortly.', code: 'sharing_unavailable' })

  if (req.method === 'GET') {
    const { data, error } = await admin.from('recipe_shares')
      .select('id, source_key, created_at, recipe')
      .eq('user_id', userId).is('revoked_at', null)
      .order('created_at', { ascending: false }).limit(200)
    if (error) return tableMissing(error) ? unavailable() : res.status(500).json({ error: 'Could not load your shared links.' })
    return res.status(200).json({
      shares: (data || []).map(r => ({
        id: r.id, sourceKey: r.source_key, createdAt: r.created_at, url: publicRecipeUrl(r.id),
        name: r.recipe?.transformedRecipe?.name || '', imageUrl: r.recipe?.imageUrl || null,
      })),
    })
  }

  const body = parseBody(req)

  if (req.method === 'DELETE') {
    if (isShareId(body.id)) {
      const { error } = await admin.from('recipe_shares')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', body.id).eq('user_id', userId)
      if (error && !tableMissing(error)) return res.status(500).json({ error: 'Could not stop sharing. Please try again.' })
    }
    if (isShareId(body.savedRecipeId)) {
      // Older links point at the saved recipe itself. Turn its public flag off,
      // and disable any newer link made from the same saved recipe.
      const { error } = await admin.from('saved_recipes')
        .update({ is_shared: false })
        .eq('id', body.savedRecipeId).eq('user_id', userId)
      if (error) return res.status(500).json({ error: 'Could not stop sharing. Please try again.' })
      await admin.from('recipe_shares').update({ revoked_at: new Date().toISOString() })
        .eq('user_id', userId).eq('source_key', `s:${body.savedRecipeId}`)
    }
    if (!isShareId(body.id) && !isShareId(body.savedRecipeId)) return res.status(400).json({ error: 'Nothing to stop sharing.' })
    return res.status(200).json({ ok: true })
  }

  // POST — create or reuse.
  const sourceKey = typeof body.sourceKey === 'string' ? body.sourceKey : ''
  if (!SOURCE_KEY.test(sourceKey)) return res.status(400).json({ error: 'This recipe cannot be shared.', code: 'bad_request' })
  const recipe = sanitizePublicRecipe(body.recipe)
  if (!recipe) return res.status(400).json({ error: 'This recipe cannot be shared.', code: 'bad_request' })

  const fail = (e) => tableMissing(e) ? unavailable() : res.status(500).json({ error: 'Could not share this recipe. Please try again.' })
  const findActive = () => admin.from('recipe_shares').select('id')
    .eq('user_id', userId).eq('source_key', sourceKey).is('revoked_at', null).maybeSingle()
  const refresh = async (id) => {
    // Same link, latest content (e.g. the customer edited ingredients).
    const { error } = await admin.from('recipe_shares')
      .update({ recipe, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId)
    return error
  }

  const { data: existing, error: findError } = await findActive()
  if (findError) return fail(findError)
  if (existing) {
    const e = await refresh(existing.id)
    if (e) return fail(e)
    return res.status(200).json({ id: existing.id, url: publicRecipeUrl(existing.id), reused: true })
  }

  const { count, error: countError } = await admin.from('recipe_shares')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId).is('revoked_at', null)
  if (countError) return fail(countError)
  if ((count || 0) >= MAX_ACTIVE_SHARES) {
    return res.status(429).json({ error: 'You have a lot of shared links. Stop sharing a few to share more.', code: 'share_cap' })
  }

  const { data, error } = await admin.from('recipe_shares')
    .insert({ user_id: userId, source_key: sourceKey, recipe })
    .select('id').single()
  if (error?.code === '23505') {
    // Two taps at once: the other request created the link first. Use it.
    const { data: again } = await findActive()
    if (again) return res.status(200).json({ id: again.id, url: publicRecipeUrl(again.id), reused: true })
  }
  if (error) return fail(error)
  return res.status(200).json({ id: data.id, url: publicRecipeUrl(data.id) })
}
