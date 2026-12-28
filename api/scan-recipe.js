import Anthropic from '@anthropic-ai/sdk'
import { guardUsage, applyCors } from './_lib/usage.js'
import { rateLimit } from './_lib/rateLimit.js'
import { parseJsonResponse } from './recipeConsistency.js'

// Recipe-card photo → recipe text (1.2.0).
//
// The app downsizes 1–2 photos on the device and sends them here. One vision
// call reads the card; the text goes back to the recipe box for the customer to
// check and fix BEFORE they transform it. Nothing is stored: the photos exist
// only in this request's memory and are not written to a database, storage or
// logs. Scanning does not use a Recipe Upgrade; it is rate-limited and needs a
// signed-in account. Ledger kind 'sync' (the small-helper budget: 15 per 10 min,
// 60 per day per account) avoids a database change; a per-instance limit below
// is stricter.
export const config = { maxDuration: 60 }

export const SCAN_MODEL = 'claude-sonnet-4-6'
export const MAX_IMAGES = 2
export const MAX_IMAGE_BYTES = 2_500_000          // per photo, after the app's downsizing (~300–600 KB typical)
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const SCAN_BURST = 8                               // per account per 10 minutes, per warm instance

export const SCAN_PROMPT = `You read photos of recipe cards, cookbook pages and handwritten recipes and copy the recipe as text.

Rules:
- Copy what is written. Do NOT add, remove, improve, convert or correct ingredients, amounts or steps. Keep the original language.
- Keep fractions and units exactly as written (1/2, ½, T, tsp, c., oz). Keep abbreviations as written.
- If a word, number or amount cannot be read with confidence, write your best reading followed by [?]. Never guess silently.
- If two photos are given they are the front and back of the same card, in order; combine them into one recipe.
- Ignore stains, decorations and printed card headings (such as "From the kitchen of"), but keep the cook's name if it appears as part of the recipe title or a note.
- If the photo does not show a recipe, set "isRecipe" to false.

Respond ONLY with JSON:
{
  "isRecipe": true or false,
  "title": "recipe title as written, or empty string",
  "language": "the language the card is written in, as a 2-letter code such as en or es",
  "text": "the recipe as plain text: the title on the first line, then an ingredients heading with one ingredient per line starting with '- ', then an instructions heading with numbered steps. Write the two headings in the card's language: 'Ingredients:' and 'Instructions:' for English, 'Ingredientes:' and 'Instrucciones:' for Spanish. Include serving size, oven temperature, pan size and notes exactly as written.",
  "uncertain": number of [?] marks used
}`

// The two section headings we add (never the cook's own words) follow the
// card's language. Deterministic, so a Spanish card never gets English headings.
const HEADINGS = {
  es: { ingredients: 'Ingredientes:', instructions: 'Instrucciones:' },
}
export function localizeHeadings(text, language) {
  const h = HEADINGS[String(language || '').toLowerCase().slice(0, 2)]
  if (!h || typeof text !== 'string') return text
  return text
    .replace(/^[ \t]*Ingredients:[ \t]*$/im, h.ingredients)
    .replace(/^[ \t]*(Instructions|Directions):[ \t]*$/im, h.instructions)
}

function badRequest(res, error, code) {
  return res.status(400).json({ error, code })
}

// [{ data: base64 string, mediaType }] → validated list or an error code.
export function validateImages(images) {
  if (!Array.isArray(images) || images.length === 0) return { error: 'no_image' }
  if (images.length > MAX_IMAGES) return { error: 'too_many' }
  const out = []
  for (const img of images) {
    const mediaType = String(img?.mediaType || '').toLowerCase()
    const data = typeof img?.data === 'string' ? img.data.replace(/^data:[^,]+,/, '') : ''
    if (!ALLOWED_TYPES.has(mediaType)) return { error: 'bad_type' }
    if (!data || !/^[A-Za-z0-9+/=\s]+$/.test(data)) return { error: 'bad_data' }
    const bytes = Math.floor(data.replace(/\s/g, '').length * 3 / 4)
    if (bytes > MAX_IMAGE_BYTES) return { error: 'too_large' }
    out.push({ mediaType, data: data.replace(/\s/g, '') })
  }
  return { images: out }
}

export async function readRecipeCard({ images, client }) {
  const content = [
    ...images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } })),
    { type: 'text', text: images.length > 1 ? 'These are the front and back of one recipe card. Copy the recipe.' : 'Copy the recipe in this photo.' },
  ]
  const message = await client.messages.create({
    model: SCAN_MODEL,
    max_tokens: 2000,
    system: SCAN_PROMPT,
    messages: [{ role: 'user', content }],
  })
  const parsed = parseJsonResponse(message.content?.[0]?.text || '')
  const text = typeof parsed.text === 'string' ? localizeHeadings(parsed.text.trim(), parsed.language).slice(0, 8000) : ''
  return {
    isRecipe: parsed.isRecipe !== false && text.length > 0,
    title: typeof parsed.title === 'string' ? parsed.title.trim().slice(0, 200) : '',
    text,
    uncertain: Number.isInteger(parsed.uncertain) ? parsed.uncertain : (text.match(/\[\?\]/g) || []).length,
    usage: { input: message.usage?.input_tokens, output: message.usage?.output_tokens },
  }
}

export default async function handler(req, res) {
  applyCors(req, res)
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'This service is temporarily unavailable.' })

  const checked = validateImages(req.body?.images)
  if (checked.error === 'too_large') return badRequest(res, 'That photo is too large. Please try again.', 'too_large')
  if (checked.error) return badRequest(res, 'Please choose one or two photos of a recipe.', checked.error)

  const gate = await guardUsage(req, 'sync')
  if (!gate.ok) return res.status(gate.status).json(gate.body)
  // Signed-in accounts only (no anonymous lane for photos).
  if (!gate.user) {
    await gate.finish(false)
    return res.status(401).json({ error: 'Please sign in to scan a recipe card.', code: 'sign_in' })
  }
  if (!rateLimit(`scan:${gate.user.id}`, SCAN_BURST, 10 * 60_000)) {
    await gate.finish(false)
    return res.status(429).json({ error: 'You have scanned several cards in a row. Please wait a few minutes and try again.', code: 'rate' })
  }

  let ok = false
  try {
    const t0 = Date.now()
    const result = await readRecipeCard({ images: checked.images, client: new Anthropic({ apiKey }) })
    // Timing and token counts only; never the photo or the recipe text.
    console.log('[scan] done', JSON.stringify({ ms: Date.now() - t0, photos: checked.images.length, isRecipe: result.isRecipe, uncertain: result.uncertain, ...result.usage }))
    ok = true
    await gate.finish(true)
    if (!result.isRecipe) {
      return res.json({ isRecipe: false, text: '', title: '', uncertain: 0 })
    }
    return res.json({ isRecipe: true, title: result.title, text: result.text, uncertain: result.uncertain })
  } catch (err) {
    console.error('[scan] error:', err.message)
    if (err.error?.type === 'overloaded_error' || err.status === 503 || err.status === 529) {
      return res.status(503).json({ error: '🌿 Our kitchen is a little busy right now. Please try again in a moment!' })
    }
    return res.status(500).json({ error: 'We could not read that photo. Please try again, or type the recipe instead.' })
  } finally {
    if (!ok) await gate.finish(false)
  }
}
