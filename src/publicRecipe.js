// The ONLY fields of a recipe that may ever leave the owner's account.
// Used by the server (/api/public-recipe, /api/share, the crawler middleware)
// and by the app (Copy Full Recipe), so a public page, a Facebook preview and a
// copied post can never contain more than this. Pure, no dependencies, runs in
// Node, the Edge runtime and the browser.
//
// Deliberately NOT public: user_id, the text the customer typed
// (originalRecipe), originalName, appliedRestrictions, detectedGoals,
// whyTheseSwaps and encouragement (free text written after reading the
// customer's dietary profile, so it can repeat personal health details),
// imagePrompt, usageId, shoppingList, model/timing metadata.

export const PUBLIC_SITE = 'https://old2new.app'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export const isShareId = (v) => typeof v === 'string' && UUID.test(v)

export const publicRecipeUrl = (id) => `${PUBLIC_SITE}/recipe/${id}`

// Recipe photos live in this project's public "recipe-images" bucket. Any
// other URL is dropped so a share can't point the preview at another site.
const IMAGE_RE = /^https:\/\/[a-z0-9]{20}\.supabase\.co\/storage\/v1\/object\/public\/recipe-images\/[A-Za-z0-9._\/-]{1,200}$/

const LIMITS = { name: 160, short: 40, amount: 80, item: 200, note: 240, step: 1500, swap: 200, reason: 400, diet: 60 }

function text(v, max) {
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  return String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max)
}

function num(v, max = 100000) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : null
}

function macroSet(m) {
  if (!m || typeof m !== 'object') return null
  const out = {}
  for (const k of ['protein', 'carbs', 'fat', 'fiber']) {
    const n = num(m[k], 5000)
    if (n !== null) out[k] = n
  }
  return Object.keys(out).length ? out : null
}

// Returns a new object with display fields only, or null if there is no
// recipe worth showing (no name and no ingredients/instructions).
export function sanitizePublicRecipe(data) {
  if (!data || typeof data !== 'object') return null
  const tr = data.transformedRecipe && typeof data.transformedRecipe === 'object' ? data.transformedRecipe : {}

  const ingredients = (Array.isArray(tr.ingredients) ? tr.ingredients : []).slice(0, 80).map(i => {
    if (typeof i === 'string') return { amount: '', item: text(i, LIMITS.item), note: '' }
    return { amount: text(i?.amount, LIMITS.amount), item: text(i?.item, LIMITS.item), note: text(i?.note, LIMITS.note) }
  }).filter(i => i.item)

  const instructions = (Array.isArray(tr.instructions) ? tr.instructions : []).slice(0, 60)
    .map(s => text(s, LIMITS.step)).filter(Boolean)

  const name = text(tr.name, LIMITS.name)
  if (!name && !ingredients.length && !instructions.length) return null

  const ingredientSwaps = (Array.isArray(data.ingredientSwaps) ? data.ingredientSwaps : []).slice(0, 40).map(s => ({
    original: text(s?.original, LIMITS.swap), swapped: text(s?.swapped, LIMITS.swap), reason: text(s?.reason, LIMITS.reason),
  })).filter(s => s.original && s.swapped)

  const diets = (Array.isArray(data.diets) ? data.diets : []).slice(0, 12).map(d => text(d, LIMITS.diet)).filter(Boolean)

  const before = macroSet(data.macros?.before)
  const after = macroSet(data.macros?.after)
  const image = typeof data.imageUrl === 'string' && IMAGE_RE.test(data.imageUrl) ? data.imageUrl : null

  return {
    transformedRecipe: {
      name,
      servings: num(tr.servings, 1000),
      prepTime: text(tr.prepTime, LIMITS.short),
      cookTime: text(tr.cookTime, LIMITS.short),
      ingredients,
      instructions,
    },
    ingredientSwaps,
    caloriesBefore: num(data.caloriesBefore, 20000),
    caloriesAfter: num(data.caloriesAfter, 20000),
    macros: before || after ? { before, after } : null,
    diets,
    imageUrl: image,
    language: data.language === 'es' ? 'es' : 'en',
  }
}

// Short description for link previews: "148 cal per serving · High Protein".
export function publicDescription(recipe) {
  if (!recipe) return ''
  const es = recipe.language === 'es'
  const parts = []
  if (recipe.caloriesAfter != null) parts.push(es ? `${recipe.caloriesAfter} cal por porción` : `${recipe.caloriesAfter} cal per serving`)
  if (recipe.diets?.length) parts.push(recipe.diets.join(', '))
  parts.push(es ? 'Receta saludable de Old2New' : 'Healthier recipe on Old2New')
  return parts.join(' · ')
}

// Server side: load one public recipe by link id with the service role, over
// plain REST (works in the Edge runtime and Node without supabase-js).
// Looks in recipe_shares first (active links), then in saved_recipes for links
// created by earlier app versions (is_shared = true). Returns the sanitized
// recipe or null. Never throws.
export async function loadPublicRecipe(id, { url, key, fetchImpl = fetch } = {}) {
  if (!isShareId(id) || !url || !key) return null
  const headers = { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' }
  const get = async (path) => {
    try {
      const res = await fetchImpl(`${url}/rest/v1/${path}`, { headers })
      if (!res.ok) return null
      const rows = await res.json()
      return Array.isArray(rows) && rows.length ? rows[0] : null
    } catch { return null }
  }
  const share = await get(`recipe_shares?select=recipe&id=eq.${id}&revoked_at=is.null&limit=1`)
  if (share?.recipe) return sanitizePublicRecipe(share.recipe)
  const saved = await get(`saved_recipes?select=recipe_data&id=eq.${id}&is_shared=eq.true&limit=1`)
  if (saved?.recipe_data) return sanitizePublicRecipe(saved.recipe_data)
  return null
}
