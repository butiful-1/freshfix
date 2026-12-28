// Getting the finished cookbook PDF to the customer, and keeping the screen
// honest while it happens.

// A multiple of 3 bytes, so every chunk is a clean piece of base64.
export const SAVE_CHUNK_BYTES = 3 * 256 * 1024   // 768 KB

export async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

// iPhone/iPad app: write the PDF into the app's cache in small pieces (one very
// large message to the native layer can stall), then return its file address.
// `fs` is @capacitor/filesystem's Filesystem and `directory` its Cache directory.
export async function writePdfInChunks(blob, { fs, directory, path = 'my-old2new-cookbook.pdf', onProgress, chunkBytes = SAVE_CHUNK_BYTES } = {}) {
  try { await fs.deleteFile({ path, directory }) } catch { /* nothing to delete the first time */ }
  let uri = null
  let first = true
  const total = Math.max(1, blob.size)
  for (let offset = 0; offset < blob.size; offset += chunkBytes) {
    const data = await blobToBase64(blob.slice(offset, offset + chunkBytes))
    if (first) {
      const res = await fs.writeFile({ path, data, directory })
      uri = res?.uri || null
      first = false
    } else {
      await fs.appendFile({ path, data, directory })
    }
    onProgress?.(Math.min(1, (offset + chunkBytes) / total))
  }
  if (!uri) uri = (await fs.getUri({ path, directory }))?.uri
  return uri
}

// Runs `work(touch)` and fails with Error('stalled') if it goes quiet for longer
// than `quietMs` (call touch() whenever progress is made) or runs past `maxMs`.
// The work itself cannot be cancelled, so callers should ignore a late result.
export function withStallGuard(work, { quietMs = 90000, maxMs = 8 * 60000, tickMs = 2000, now = () => Date.now() } = {}) {
  return new Promise((resolve, reject) => {
    const started = now()
    let last = started
    let finished = false
    const finish = (fn, v) => { if (finished) return; finished = true; clearInterval(timer); fn(v) }
    const timer = setInterval(() => {
      const t = now()
      if (t - last > quietMs || t - started > maxMs) finish(reject, new Error('stalled'))
    }, tickMs)
    Promise.resolve().then(() => work(() => { last = now() })).then(v => finish(resolve, v), e => finish(reject, e))
  })
}
