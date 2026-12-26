// "Share Recipe Image": the real food photo with a small, subtle old2new.app
// mark in the corner, handed to the device's share sheet (Facebook, Instagram,
// Messages, Save Image…). Where a browser can't share files, the image is
// downloaded instead. The photo is drawn at its full size; JPEG at high quality
// keeps it sharp while staying small enough for every share target.
import { isNativeApp } from './authRedirect'

export function imageFileName(name) {
  const slug = String(name || 'recipe').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'recipe'
  return `${slug}-old2new.jpg`
}

// Draws the corner mark. Exported for tests (works with any 2D context).
export function drawBrandMark(ctx, width, height) {
  const size = Math.max(14, Math.round(width * 0.026))
  const pad = Math.round(size * 0.7)
  const label = '🌿 old2new.app'
  ctx.font = `600 ${size}px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
  const textW = ctx.measureText(label).width
  const boxW = textW + pad * 2
  const boxH = size + pad * 1.2
  const x = width - boxW - pad
  const y = height - boxH - pad
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)'
  const r = boxH / 2
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + boxW, y, x + boxW, y + boxH, r)
  ctx.arcTo(x + boxW, y + boxH, x, y + boxH, r)
  ctx.arcTo(x, y + boxH, x, y, r)
  ctx.arcTo(x, y, x + boxW, y, r)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + pad, y + boxH / 2 + 1)
  return { x, y, w: boxW, h: boxH }
}

export async function brandedImageBlob(imageUrl, { fetchImpl = fetch } = {}) {
  const res = await fetchImpl(imageUrl, { mode: 'cors', cache: 'force-cache' })
  if (!res.ok) throw new Error('image_unavailable')
  const source = await res.blob()
  try {
    const bitmap = await createImageBitmap(source)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    drawBrandMark(ctx, canvas.width, canvas.height)
    const out = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    if (out) return out
  } catch { /* fall through: share the untouched photo */ }
  return source
}

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1])
  reader.onerror = () => reject(new Error('read_failed'))
  reader.readAsDataURL(blob)
})

// Returns 'shared' | 'downloaded' | 'cancelled'. Throws if the photo can't be loaded.
export async function shareRecipeImage({ imageUrl, name }) {
  if (!imageUrl) throw new Error('image_unavailable')
  const blob = await brandedImageBlob(imageUrl)
  const fileName = imageFileName(name)
  const isCancel = (e) => e?.name === 'AbortError' || /cancel/i.test(String(e?.message || e))

  if (isNativeApp()) {
    // iOS/Android app: write to the cache and use the system share sheet.
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const file = await Filesystem.writeFile({ path: fileName, data: await blobToBase64(blob), directory: Directory.Cache })
    try {
      await Share.share({ title: name, files: [file.uri] })
      return 'shared'
    } catch (e) {
      if (isCancel(e)) return 'cancelled'
      await Share.share({ title: name, url: file.uri })
      return 'shared'
    }
  }

  const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' })
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    try {
      // Photo only: several apps (Instagram, Facebook) drop or mangle extra text.
      await navigator.share({ files: [file], title: name })
      return 'shared'
    } catch (e) {
      if (isCancel(e)) return 'cancelled'
      // e.g. NotAllowedError after the tap expired — fall back to download.
    }
  }
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(href), 10000)
  return 'downloaded'
}
