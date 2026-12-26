// Share Recipe · Copy Full Recipe · Share Recipe Image (+ Stop sharing).
//   mode="owner"  results screen: Share Recipe creates (or reuses) the public link.
//   mode="public" public recipe page: shares the page's own link.
import { forwardRef, useImperativeHandle, useState, useEffect } from 'react'
import { useI18n } from '../../i18n/index.jsx'
import { isNativeApp } from '../../authRedirect'
import { buildCopyText } from '../../recipeText.js'
import { facebookShareUrl } from '../../shareClient.js'

const isTouch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
// Two-up buttons: labels may wrap (Spanish labels are longer).
const PAIR = { flex: 1, minWidth: 130, whiteSpace: 'normal', lineHeight: 1.25, height: 'auto', minHeight: 44, padding: '9px 10px', fontSize: 13.5, textAlign: 'center' }

const isCancel = (e) => e?.name === 'AbortError' || /cancel/i.test(String(e?.message || e))

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older WebViews: hidden textarea + execCommand.
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch { return false }
  }
}

// Opens the device share sheet with the link. Returns true when the sheet was
// shown (shared or dismissed), false when there is no suitable sheet.
async function shareLinkNatively(url, title) {
  if (isNativeApp()) {
    try {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title, url })
      return true
    } catch (e) { return isCancel(e) }
  }
  // Desktop share sheets rarely include Facebook, so desktop gets the panel.
  if (typeof navigator !== 'undefined' && navigator.share && isTouch()) {
    try { await navigator.share({ title, url }); return true } catch (e) { return isCancel(e) }
  }
  return false
}

const ShareActions = forwardRef(function ShareActions({ recipe, mode = 'owner', shareUrl = null, onCreateLink, onStopSharing }, ref) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [url, setUrl] = useState(shareUrl)
  useEffect(() => { setUrl(shareUrl) }, [shareUrl])

  const name = recipe?.transformedRecipe?.name || t('results.defaultName')
  const flash = (msg) => { setError(''); setNotice(msg); setTimeout(() => setNotice(n => (n === msg ? '' : n)), 4000) }
  const fail = (msg) => { setNotice(''); setError(msg || t('share.error')) }

  const handleShareRecipe = async () => {
    if (busy) return
    setBusy('link'); setError('')
    try {
      let link = url
      if (!link && mode === 'owner') {
        link = await onCreateLink?.()
        if (!link) throw new Error()
        setUrl(link)
      }
      if (!link) return
      const shown = await shareLinkNatively(link, name)
      if (!shown && await copyText(link)) flash(t('share.linkCopied'))
    } catch (e) {
      fail(e?.message && e.message.length < 160 ? e.message : '')
    } finally {
      setBusy(null)
    }
  }
  useImperativeHandle(ref, () => ({ share: handleShareRecipe }))

  const handleCopyLink = async () => {
    if (url && await copyText(url)) flash(t('share.linkCopied'))
  }

  const handleCopyRecipe = async () => {
    // Includes the link only if the recipe is already public — copying is not
    // a decision to publish it.
    const ok = await copyText(buildCopyText(recipe, { url: url || '' }))
    ok ? flash(t('share.recipeCopied')) : fail()
  }

  const handleShareImage = async () => {
    if (busy) return
    if (!recipe?.imageUrl) return fail(t('share.imageUnavailable'))
    setBusy('image'); setError('')
    try {
      const { shareRecipeImage } = await import('../../shareImage.js')
      const outcome = await shareRecipeImage({ imageUrl: recipe.imageUrl, name })
      if (outcome === 'downloaded') flash(t('share.imageDownloaded'))
    } catch {
      fail(t('share.imageUnavailable'))
    } finally {
      setBusy(null)
    }
  }

  const handleStop = async () => {
    if (busy) return
    setBusy('stop'); setError('')
    try {
      await onStopSharing?.()
      setUrl(null)
      flash(t('share.stopped'))
    } catch (e) {
      fail(e?.message && e.message.length < 160 ? e.message : '')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="share-actions" data-testid="share-actions" style={{ margin: '12px 16px', padding: 14, border: '1.5px solid var(--green-light)', borderRadius: 16, background: 'var(--green-pale, #F0FDF4)' }}>
      {mode === 'owner' && (
        <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 10px' }}>{t('share.sectionTitle')}</p>
      )}
      <button className="btn btn-primary" data-testid="share-recipe" onClick={handleShareRecipe} disabled={busy === 'link'} style={{ width: '100%' }}>
        {busy === 'link' ? <><div className="spinner" /> {t('share.working')}</> : t('share.shareRecipe')}
      </button>
      {mode === 'owner' && !url && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '6px 2px 0', lineHeight: 1.4 }}>{t('share.publicNote')}</p>
      )}

      {url && (
        <div data-testid="share-link-panel" style={{ marginTop: 10, padding: '10px 12px', background: 'white', border: '1px solid var(--gray-200)', borderRadius: 12 }}>
          {mode === 'owner' && (
            <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--green-dark)', margin: '0 0 8px' }}>{t('share.publicOn')}</p>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn btn-outline" href={facebookShareUrl(url)} target="_blank" rel="noopener noreferrer" style={{ ...PAIR, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {t('share.facebook')}
            </a>
            <button className="btn btn-outline" onClick={handleCopyLink} style={PAIR}>{t('share.copyLink')}</button>
          </div>
          {mode === 'owner' && onStopSharing && (
            <button type="button" data-testid="stop-sharing" onClick={handleStop} disabled={busy === 'stop'}
              style={{ marginTop: 8, background: 'none', border: 'none', padding: 4, color: 'var(--text-muted)', fontSize: 12, fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--font)' }}>
              {busy === 'stop' ? t('share.working') : t('share.stop')}
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button className="btn btn-outline" data-testid="copy-recipe" onClick={handleCopyRecipe} style={PAIR}>{t('share.copyRecipe')}</button>
        {recipe?.imageUrl && (
          <button className="btn btn-outline" data-testid="share-image" onClick={handleShareImage} disabled={busy === 'image'} style={PAIR}>
            {busy === 'image' ? t('share.working') : t('share.shareImage')}
          </button>
        )}
      </div>

      {(notice || error) && (
        <p role="status" style={{ fontSize: 13, margin: '10px 2px 0', fontWeight: 600, color: error ? 'var(--red, #DC2626)' : 'var(--green-dark)' }}>
          {error || notice}
        </p>
      )}
    </div>
  )
})

export default ShareActions
