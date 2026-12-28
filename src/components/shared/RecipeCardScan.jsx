import { useRef, useState } from 'react'
import { useI18n } from '../../i18n/index.jsx'
import { apiUrl } from '../../apiBase'
import { apiFetch } from '../../apiAuth.js'
import { fileToJpegDataUrl } from '../../cookbook/cookbookImages.js'

// "Scan a recipe card" (1.2.0). The customer picks one or two photos (front and
// back) with the phone's own photo picker or camera. Photos are downsized on
// the device, read once by /api/scan-recipe, and never stored. The text goes
// into the recipe box for the customer to check and fix before transforming;
// nothing is transformed automatically. Scanning does not use a Recipe Upgrade.
export const SCAN_MAX_PHOTOS = 2
export const SCAN_PHOTO_PX = 1600

export default function RecipeCardScan({ currentText, onText, disabled }) {
  const { t } = useI18n()
  const fileRef = useRef(null)
  const [photos, setPhotos] = useState([])         // data URLs, in memory only
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)       // { uncertain, previous }

  async function handleFiles(e) {
    const files = Array.from(e.target.files || []).slice(0, SCAN_MAX_PHOTOS)
    e.target.value = ''
    if (!files.length) return
    setError('')
    setResult(null)
    const prepared = []
    for (const f of files) {
      const url = await fileToJpegDataUrl(f, SCAN_PHOTO_PX)
      if (url) prepared.push(url)
    }
    if (!prepared.length) { setError(t('scan.err.photo')); return }
    setPhotos(prev => [...prev, ...prepared].slice(0, SCAN_MAX_PHOTOS))
  }

  async function read() {
    if (!photos.length || busy) return
    setBusy(true)
    setError('')
    try {
      const res = await apiFetch(apiUrl('/api/scan-recipe'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images: photos.map(p => ({ mediaType: 'image/jpeg', data: p.split(',')[1] })) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.error || t('scan.err.generic')); return }
      if (!data.isRecipe) { setError(t('scan.err.notRecipe')); return }
      setResult({ uncertain: data.uncertain || 0, previous: currentText || '' })
      onText(data.text)
      setPhotos([])                                  // done with them; nothing kept
    } catch {
      setError(t('scan.err.connect'))
    } finally {
      setBusy(false)
    }
  }

  function undo() {
    onText(result?.previous || '')
    setResult(null)
  }

  const small = { fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.5 }

  return (
    <div style={{ margin: '-4px 0 16px' }} data-testid="recipe-card-scan">
      {photos.length === 0 && !result && (
        <button
          type="button"
          className="btn btn-outline"
          style={{ width: '100%', minHeight: 52, fontSize: 17 }}
          disabled={disabled || busy}
          onClick={() => fileRef.current?.click()}
        >
          📷 {t('scan.button')}
        </button>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={handleFiles} aria-hidden="true" tabIndex={-1} />

      {photos.length > 0 && (
        <div style={{ border: '1.5px solid var(--green-light)', borderRadius: 14, padding: 12, background: 'var(--green-bg)' }}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            {photos.map((p, i) => (
              <div key={i} style={{ position: 'relative' }}>
                <img src={p} alt={t('scan.photoAlt', { n: i + 1 })} style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--gray-300)' }} />
                <button
                  type="button"
                  aria-label={t('scan.removePhoto', { n: i + 1 })}
                  onClick={() => setPhotos(prev => prev.filter((_, k) => k !== i))}
                  disabled={busy}
                  style={{ position: 'absolute', top: -10, right: -10, width: 32, height: 32, borderRadius: 16, border: 'none', background: 'var(--text-primary)', color: 'white', fontSize: 16, cursor: 'pointer' }}
                >×</button>
              </div>
            ))}
            {photos.length < SCAN_MAX_PHOTOS && (
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
                style={{ width: 84, height: 84, borderRadius: 10, border: '1.5px dashed var(--green-dark)', background: 'white', color: 'var(--green-dark)', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font)' }}>
                + {t('scan.addBack')}
              </button>
            )}
          </div>
          <button type="button" className="btn btn-primary" style={{ width: '100%', minHeight: 52, fontSize: 17 }} onClick={read} disabled={busy}>
            {busy ? <><div className="spinner" /> {t('scan.reading')}</> : t('scan.read')}
          </button>
          <p style={{ ...small, fontSize: 14, marginTop: 8 }}>🔒 {t('scan.privacy')}</p>
        </div>
      )}

      {result && (
        <div role="status" style={{ border: '1.5px solid #FCD34D', background: 'var(--amber-pale)', borderRadius: 14, padding: 12 }}>
          <p style={{ ...small, color: 'var(--amber-dark)', fontWeight: 700 }}>✍️ {t('scan.review')}</p>
          {result.uncertain > 0 && <p style={{ ...small, marginTop: 4 }}>{t('scan.uncertain', { count: result.uncertain })}</p>}
          <button type="button" onClick={undo} style={{ marginTop: 6, background: 'none', border: 'none', padding: '6px 0', color: 'var(--green-dark)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontSize: 15, fontFamily: 'var(--font)' }}>
            {t('scan.undo')}
          </button>
        </div>
      )}

      {error && (
        <div className="error-msg" style={{ marginTop: 8 }} role="alert">
          <span className="error-icon">⚠️</span>
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}
