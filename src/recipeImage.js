// Image-only request for a recipe that is already on screen. Resolves with the
// image fields or rejects (HTTP error, bad body, network error, or timeout) so
// the caller can stop the spinner and offer "Retry image". Never touches recipe text.
export async function fetchRecipeImage(url, imagePrompt, { fetchImpl = fetch, timeoutMs = 55000 } = {}) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imagePrompt }),
      signal: controller.signal,
    })
    if (!r.ok) throw new Error(`image request failed (${r.status})`)
    const img = await r.json()
    if (!img?.imageUrl) throw new Error('no image returned')
    return img
  } finally {
    clearTimeout(timeoutId)
  }
}
