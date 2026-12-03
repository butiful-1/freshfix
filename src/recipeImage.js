import { apiFetch } from './apiAuth.js'

// Image-only request for a recipe that is already on screen. Resolves with the
// image fields or rejects (HTTP error, bad body, network error, or timeout) so
// the caller can stop the spinner and offer "Retry image". Never touches recipe text.
// `transformId` is the usage id the recipe response carried; it lets the server tie
// retries to this one recipe (and never charge a second transformation for them).
export async function fetchRecipeImage(url, imagePrompt, { fetchImpl = fetch, timeoutMs = 55000, transformId = null, send = apiFetch } = {}) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await send(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(transformId ? { imagePrompt, transformId } : { imagePrompt }),
      signal: controller.signal,
    }, { fetchImpl })
    if (!r.ok) {
      const err = new Error(`image request failed (${r.status})`)
      err.status = r.status
      throw err
    }
    const img = await r.json()
    if (!img?.imageUrl) throw new Error('no image returned')
    return img
  } finally {
    clearTimeout(timeoutId)
  }
}
