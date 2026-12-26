// App side of recipe sharing: create / reuse / stop public links.
// The server stores only the sanitized display copy (src/publicRecipe.js).
import { apiUrl } from './apiBase'
import { apiFetch } from './apiAuth.js'
import { publicRecipeUrl, isShareId } from './publicRecipe.js'

const KEY_SAFE = /[^A-Za-z0-9._:-]/g

// Stable identity of "this recipe" for the customer, so sharing it again (before
// or after saving it) reuses the same link instead of creating duplicates.
//   u:<usage id>  every recipe made while signed in (server-issued, survives saving)
//   s:<saved id>  older saved recipes without a usage id
//   t:<temp id>   anything else (unsaved, no usage id)
export function shareSourceKey(recipe) {
  if (!recipe) return null
  const clean = (v) => String(v).replace(KEY_SAFE, '').slice(0, 180)
  if (recipe.usageId && clean(recipe.usageId)) return `u:${clean(recipe.usageId)}`
  if (isShareId(recipe.id)) return `s:${recipe.id}`
  if (recipe.id != null && clean(recipe.id)) return `t:${clean(recipe.id)}`
  return null
}

export const isSavedRecipeId = (id) => isShareId(id)

// The public link already in place for this recipe, or null.
//   shares: [{ id, sourceKey, url }] from GET /api/share
export function existingShareUrl(recipe, shares = []) {
  if (!recipe) return null
  const key = shareSourceKey(recipe)
  const s = key && shares.find(x => x.sourceKey === key)
  if (s) return s.url
  if (isSavedRecipeId(recipe.id) && recipe.is_shared) return publicRecipeUrl(recipe.id)
  return null
}

async function readJson(res) {
  try { return await res.json() } catch { return {} }
}

export class ShareError extends Error {
  constructor(message, code) { super(message); this.code = code }
}

// Creates (or reuses) the public link. Returns { id, url, share }.
// fallbackMarkShared(id): used only if the server's sharing table isn't
// installed yet, for saved recipes (the link then points at the saved recipe,
// exactly as earlier app versions did).
export async function createShareLink(recipe, { fetchImpl, fallbackMarkShared } = {}) {
  const sourceKey = shareSourceKey(recipe)
  if (!sourceKey) throw new ShareError('This recipe cannot be shared.', 'bad_request')
  const res = await apiFetch(apiUrl('/api/share'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ recipe, sourceKey }),
  }, fetchImpl ? { fetchImpl } : undefined)
  const body = await readJson(res)
  if (res.ok && isShareId(body.id)) {
    return { id: body.id, url: body.url || publicRecipeUrl(body.id), share: { id: body.id, sourceKey, url: body.url || publicRecipeUrl(body.id), name: recipe?.transformedRecipe?.name || '', imageUrl: recipe?.imageUrl || null } }
  }
  if (res.status === 503 && body.code === 'sharing_unavailable' && isSavedRecipeId(recipe?.id) && fallbackMarkShared) {
    await fallbackMarkShared(recipe.id)
    return { id: recipe.id, url: publicRecipeUrl(recipe.id), share: null, legacy: true }
  }
  throw new ShareError(body.error || 'Could not share this recipe. Please try again.', body.code || `http_${res.status}`)
}

// Stops every public link for this recipe. The recipe itself is kept.
export async function stopSharingRecipe(recipe, shares = [], { fetchImpl } = {}) {
  const key = shareSourceKey(recipe)
  const share = key && shares.find(x => x.sourceKey === key)
  const payload = {}
  if (share) payload.id = share.id
  if (isSavedRecipeId(recipe?.id) && recipe.is_shared) payload.savedRecipeId = recipe.id
  if (!payload.id && !payload.savedRecipeId) return { ok: true, nothing: true }
  return stopSharing(payload, { fetchImpl })
}

export async function stopSharing(payload, { fetchImpl } = {}) {
  const res = await apiFetch(apiUrl('/api/share'), {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, fetchImpl ? { fetchImpl } : undefined)
  const body = await readJson(res)
  if (!res.ok) throw new ShareError(body.error || 'Could not stop sharing. Please try again.', body.code || `http_${res.status}`)
  return { ok: true }
}

// My active links ([] if not signed in or sharing isn't available yet).
export async function listShares({ fetchImpl } = {}) {
  try {
    const res = await apiFetch(apiUrl('/api/share'), { method: 'GET' }, fetchImpl ? { fetchImpl } : undefined)
    if (!res.ok) return []
    const body = await readJson(res)
    return Array.isArray(body.shares) ? body.shares : []
  } catch {
    return []
  }
}

export const facebookShareUrl = (url) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`
