// Image preparation for the personal cookbook PDF, done entirely on the device.
//
// - Food photos are stored as 1024 px PNGs (about 1–2 MB each). Embedding them
//   as-is would make a 100-recipe cookbook hundreds of MB, so each one is
//   redrawn as a small JPEG before it goes into the PDF.
// - The optional personal photo is read from the file the customer picks, used
//   only to build the PDF in memory, and never uploaded or stored by Old2New.

export const RECIPE_IMAGE_PX = 720
export const PERSONAL_PHOTO_PX = 1400
export const JPEG_QUALITY = 0.75
const LOAD_TIMEOUT_MS = 15000

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'          // food photos come from Supabase public storage (CORS *)
    const timer = setTimeout(() => reject(new Error('image timeout')), LOAD_TIMEOUT_MS)
    img.onload = () => { clearTimeout(timer); resolve(img) }
    img.onerror = () => { clearTimeout(timer); reject(new Error('image failed')) }
    img.src = src
  })
}

// Scales so the longest side is at most maxPx; never enlarges.
export function scaledSize(width, height, maxPx) {
  if (!width || !height) return { width: 0, height: 0 }
  const scale = Math.min(1, maxPx / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

// Returns a JPEG data URL, or null if the image could not be loaded (the
// cookbook is still made, just without that photo).
export async function toJpegDataUrl(src, maxPx = RECIPE_IMAGE_PX, quality = JPEG_QUALITY) {
  if (!src) return null
  try {
    const img = await loadImage(src)
    const { width, height } = scaledSize(img.naturalWidth, img.naturalHeight, maxPx)
    if (!width || !height) return null
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#FFFFFF'               // PNG transparency → white, not black
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    const url = canvas.toDataURL('image/jpeg', quality)
    canvas.width = 0; canvas.height = 0       // hand the bitmap memory back right away (iPhone WebView)
    return url
  } catch {
    return null
  }
}

// Reads a picked File (personal photo) without uploading it anywhere.
export async function fileToJpegDataUrl(file, maxPx = PERSONAL_PHOTO_PX) {
  if (!file || !/^image\//.test(file.type || '')) return null
  const objectUrl = URL.createObjectURL(file)
  try {
    return await toJpegDataUrl(objectUrl, maxPx, 0.85)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

// Prepares every recipe photo with limited parallelism. Returns { [key]: dataUrl }.
export async function prepareRecipeImages(recipes, { concurrency = 2, onProgress } = {}) {
  const out = {}
  let done = 0
  const queue = recipes.map((r, i) => ({ key: recipeKey(r, i), url: r.imageUrl }))
  async function worker() {
    while (queue.length) {
      const job = queue.shift()
      if (job.url) out[job.key] = await toJpegDataUrl(job.url)
      done++
      onProgress?.(done, recipes.length)
      await new Promise(r => setTimeout(r, 0))      // let the page breathe between photos
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker))
  return out
}

export function recipeKey(recipe, index) {
  return String(recipe?.id ?? `i${index}`)
}
