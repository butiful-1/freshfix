import { useRef, useState } from 'react'
import { isNativeApp } from '../authRedirect'
import { useI18n } from '../i18n/index.jsx'
import { dietLabel } from '../recipeText.js'
import { existingShareUrl, shareSourceKey } from '../shareClient.js'
import { copyText } from './shared/ShareActions.jsx'
import { buildCookbookPdf } from '../cookbook/buildCookbook.jsx'
import { chooseRecipes } from '../cookbook/recipePicker.js'
import { writePdfInChunks, withStallGuard } from '../cookbook/saveCookbook.js'
import CookbookOptionsSheet from './CookbookOptionsSheet.jsx'

const DIET_EMOJI = {
  'GLP-1 Friendly': '💊', Keto: '🥑', Mediterranean: '🫒',
  'High Protein': '💪', 'Low Sugar': '🍬', 'Low Calorie': '🔥', 'Diabetic Friendly': '❤️'
}

const BG_GRADIENTS = [
  'linear-gradient(135deg, #E8F5E9, #C8E6C9)',
  'linear-gradient(135deg, #F3E5F5, #E1BEE7)',
  'linear-gradient(135deg, #FFF3E0, #FFE0B2)',
  'linear-gradient(135deg, #E3F2FD, #BBDEFB)',
  'linear-gradient(135deg, #FCE4EC, #F8BBD9)',
  'linear-gradient(135deg, #F1F8E9, #DCEDC8)',
]

export default function SavedRecipesScreen({ recipes, onView, onDelete, shares = [], onCreateShareLink, onStopShareLink, plan, isTWA, showUpgrade, onUpgrade }) {
  const { t, lang } = useI18n()
  const canUpgrade = showUpgrade ?? !isTWA
  const [copiedId,    setCopiedId]    = useState(null)
  const [downloading, setDownloading] = useState(false)
  const [downloadErr, setDownloadErr] = useState('')
  const [showOptions, setShowOptions] = useState(false)
  const [progress, setProgress] = useState(null)

  // The personal cookbook is included with a membership (and existing Premium).
  const isPaid = plan === 'wellness' || plan === 'family'

  const runRef = useRef(0)   // a late result from an abandoned run is ignored

  const handleDownload = async (options) => {
    if (!isPaid || downloading || recipes.length === 0) return
    // Only the recipes the customer ticked go into the book.
    const chosen = chooseRecipes(recipes, options.selectedKeys || [])
    if (chosen.length === 0) { setDownloadErr(t('keepsake.pick.none')); return }
    const run = ++runRef.current
    const live = () => runRef.current === run
    setDownloading(true)
    setDownloadErr('')
    setProgress({ stage: 'starting' })
    try {
      // Build (and, in the iPhone app, save) with a watchdog so the screen can
      // never sit on "working…" forever.
      const result = await withStallGuard(async (touch) => {
        const blob = await buildCookbookPdf({
          recipes: chosen, lang, options,
          onStage: (p) => { touch(); if (live()) setProgress(p) },
        })
        touch()
        if (!isNativeApp()) return { blob }
        // The iOS WebView ignores <a download>. Write the PDF to the app's
        // cache (in small pieces) and hand it to the system share sheet (Save
        // to Files, AirDrop, Mail, Books…), the native equivalent of a download.
        if (live()) setProgress({ stage: 'saving' })
        const { Filesystem, Directory } = await import('@capacitor/filesystem')
        const uri = await writePdfInChunks(blob, { fs: Filesystem, directory: Directory.Cache, onProgress: touch })
        return { blob, uri }
      }, { quietMs: 120000 })
      if (!live()) return
      setShowOptions(false)
      // The cookbook is ready: stop showing "working" now, even while the share sheet is open.
      setDownloading(false)
      setProgress(null)
      if (result.uri) {
        const { Share } = await import('@capacitor/share')
        await Share.share({ title: t('saved.shareSheetTitle'), url: result.uri, dialogTitle: t('saved.shareSheetDialog') })
        return
      }
      const url  = URL.createObjectURL(result.blob)
      const a    = document.createElement('a')
      a.href     = url
      a.download = 'my-old2new-cookbook.pdf'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      // Dismissing the iOS share sheet rejects with a "canceled" error — not a failure.
      if (/cancel/i.test(String(e?.message || e))) return
      if (!live()) return
      console.error('[Old2New] Cookbook download failed:', e)
      // Stay on the sheet so the choices are kept and the customer can try again or pick fewer recipes.
      setDownloadErr(t(String(e?.message) === 'stalled' ? 'keepsake.error.stalled' : 'keepsake.error.generic'))
    } finally {
      if (live()) { setDownloading(false); setProgress(null) }
    }
  }

  const [shareErr, setShareErr] = useState('')
  const handleShare = async (recipe, e) => {
    e.stopPropagation()
    setShareErr('')
    try {
      const url = await onCreateShareLink?.(recipe)
      if (!url) return
      const title = recipe.transformedRecipe?.name || t('saved.defaultName')
      if (isNativeApp()) {
        const { Share } = await import('@capacitor/share')
        await Share.share({ title, url })
        return
      }
      if (navigator.share && window.matchMedia?.('(pointer: coarse)').matches) {
        await navigator.share({ title, url })
        return
      }
      if (await copyText(url)) {
        setCopiedId(recipe.id)
        setTimeout(() => setCopiedId(null), 2000)
      }
    } catch (err) {
      if (err?.name === 'AbortError' || /cancel/i.test(String(err?.message || err))) return
      setShareErr(err?.message || t('share.error'))
    }
  }

  // Links shared from the results screen without saving the recipe. They are
  // listed here so they can still be stopped later.
  const savedKeys = new Set(recipes.map(r => shareSourceKey(r)))
  const looseShares = shares.filter(s => !savedKeys.has(s.sourceKey))
  const [stoppingId, setStoppingId] = useState(null)
  const stopLoose = async (id) => {
    setStoppingId(id); setShareErr('')
    try { await onStopShareLink?.(id) } catch (err) { setShareErr(err?.message || t('share.error')) } finally { setStoppingId(null) }
  }
  const sharedLinksSection = looseShares.length > 0 && (
    <div data-testid="shared-links" style={{ margin: '4px 16px 16px', padding: 12, border: '1px solid var(--gray-200)', borderRadius: 14 }}>
      <p style={{ fontSize: 16, fontWeight: 800, margin: '0 0 2px', color: 'var(--text-primary)' }}>{t('saved.sharedLinksTitle')}</p>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: '0 0 8px' }}>{t('saved.sharedLinksNote')}</p>
      {looseShares.map(sh => (
        <div key={sh.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', borderTop: '1px solid var(--gray-100)' }}>
          {sh.imageUrl ? <img src={sh.imageUrl} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover' }} /> : <span style={{ fontSize: 24 }}>🥗</span>}
          <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sh.name || t('saved.defaultName')}</span>
          <a href={sh.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14, fontWeight: 700, color: 'var(--green-dark)' }}>{t('saved.openLink')}</a>
          <button type="button" onClick={() => stopLoose(sh.id)} disabled={stoppingId === sh.id}
            style={{ fontSize: 14, fontWeight: 700, background: 'none', border: 'none', color: 'var(--text-muted)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--font)' }}>
            {stoppingId === sh.id ? t('share.working') : t('saved.stopSharing')}
          </button>
        </div>
      ))}
    </div>
  )

  if (recipes.length === 0) {
    return (
      <div className="animate-in">
        <div className="screen-header">
          <div className="header-logo">
            <div className="header-logo-icon">🌿</div>
            <span className="header-logo-text">Old<span style={{color:'var(--amber)'}}>2</span><span>New</span></span>
          </div>
        </div>
        {sharedLinksSection}
        <div className="saved-empty">
          <div className="saved-empty-icon">📚</div>
          <h3>{t('saved.empty.title')}</h3>
          <p>{t('saved.empty.body')}</p>
        </div>
        <div className="footer-disclaimer">
          <p>{t('saved.disclaimer')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-in">
      <div className="screen-header">
        <div className="header-logo">
          <div className="header-logo-icon">🌿</div>
          <span className="header-logo-text">Old<span style={{color:'var(--amber)'}}>2</span><span>New</span></span>
        </div>
        <span style={{ fontSize: 15, color: 'var(--text-muted)', fontWeight: 600 }}>
          {t(recipes.length === 1 ? 'saved.countOne' : 'saved.countOther', { count: recipes.length })}
        </span>
      </div>

      <div style={{ padding: '16px 16px 8px' }}>
        <p style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.5px' }}>
          {t('saved.title')}
        </p>
        <p style={{ fontSize: 16, color: 'var(--text-muted)', marginTop: 4 }}>
          {t('saved.subtitle')}
        </p>
      </div>

      {/* Download My Cookbook */}
      <div style={{ padding: '0 16px 16px' }}>
        {isPaid ? (
          <div>
            <button
              onClick={() => { setDownloadErr(''); setShowOptions(true) }}
              disabled={downloading || recipes.length === 0}
              className="btn btn-primary"
              data-testid="cookbook-open"
              style={{ width: '100%', gap: 8, background: downloading ? 'var(--gray-300)' : undefined }}
            >
              {downloading
                ? <><div className="spinner" /> {t('saved.generating')}</>
                : <>📖 {t('saved.download')}</>}
            </button>
            {showOptions && (
              <CookbookOptionsSheet
                recipes={recipes}
                busy={downloading}
                progress={progress}
                error={downloadErr}
                onMake={handleDownload}
                onClose={() => setShowOptions(false)}
              />
            )}
            {downloadErr && !showOptions && (
              <p style={{ fontSize: 15, color: 'var(--red, #EF4444)', marginTop: 6, textAlign: 'center' }}>
                {downloadErr}
              </p>
            )}
          </div>
        ) : canUpgrade ? (
          <div
            onClick={onUpgrade}
            role={onUpgrade ? 'button' : undefined}
            tabIndex={onUpgrade ? 0 : undefined}
            style={{
            display: 'flex', alignItems: 'center', gap: 12,
            background: 'var(--gray-50)', border: '1.5px solid var(--gray-200)',
            borderRadius: 14, padding: '13px 16px', cursor: onUpgrade ? 'pointer' : 'default',
          }}>
            <span style={{ fontSize: 20 }}>📖</span>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 1 }}>
                {t('saved.download')}
              </p>
              <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                {t(onUpgrade ? 'saved.planRequiredTap' : 'saved.planRequired')}
              </p>
            </div>
            <span style={{ fontSize: 16, color: 'var(--text-muted)' }}>🔒</span>
          </div>
        ) : null}
      </div>

      {shareErr && <p role="alert" style={{ margin: '0 16px 10px', fontSize: 15, color: 'var(--red, #DC2626)' }}>{shareErr}</p>}
      {sharedLinksSection}

      <div className="saved-grid">
        {recipes.map((recipe, idx) => {
          const name = recipe.transformedRecipe?.name || recipe.originalName || t('saved.defaultName')
          const primaryDiet = recipe.diets?.[0]
          const emoji = DIET_EMOJI[primaryDiet] || '🥗'
          const bg = BG_GRADIENTS[idx % BG_GRADIENTS.length]
          const isShared = !!existingShareUrl(recipe, shares)

          return (
            <div
              key={recipe.id}
              className="saved-card"
              onClick={() => onView(recipe)}
              role="button"
              tabIndex={0}
            >
              <div className="saved-card-thumb" style={{ background: bg }}>
                {recipe.imageUrl ? (
                  <img
                    src={recipe.imageUrl}
                    alt=""
                    loading="lazy"
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span style={{ fontSize: 38 }}>{emoji}</span>
                )}
                {isShared && (
                  <span data-testid="shared-badge" style={{ position: 'absolute', left: 6, bottom: 6, fontSize: 13, fontWeight: 800, padding: '2px 7px', borderRadius: 8, background: 'rgba(255,255,255,0.92)', color: 'var(--green-dark)' }}>
                    🔗 {t('saved.sharedBadge')}
                  </span>
                )}
                <div style={{ position: 'absolute', top: 6, right: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button
                    className="saved-delete"
                    onClick={e => { e.stopPropagation(); onDelete(recipe.id) }}
                    aria-label={t('saved.deleteAria')}
                    title={t('saved.deleteTitle')}
                    style={{ position: 'static' }}
                  >
                    ✕
                  </button>
                  <button
                    onClick={e => handleShare(recipe, e)}
                    aria-label={t('saved.shareAria')}
                    title={copiedId === recipe.id ? t('saved.copied') : t('saved.copyLink')}
                    style={{
                      width: 26, height: 26, borderRadius: 8,
                      background: 'rgba(255,255,255,0.85)', border: 'none',
                      cursor: 'pointer', fontSize: 14, fontWeight: 700,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'var(--green-dark)',
                    }}
                  >
                    {copiedId === recipe.id ? '✓' : '↑'}
                  </button>
                </div>
              </div>
              <div className="saved-card-body">
                <div className="saved-card-name">{name}</div>
                <div className="saved-card-cal">
                  {t('saved.cardMeta', { cal: recipe.caloriesAfter, servings: recipe.transformedRecipe?.servings || '?' })}
                </div>
                <div className="saved-card-diets">
                  {recipe.diets?.slice(0, 2).map(d => (
                    <span key={d} className="saved-card-diet">{dietLabel(lang, d)}</span>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="footer-disclaimer" style={{ marginTop: 8 }}>
        <p>{t('saved.disclaimer')}</p>
      </div>
    </div>
  )
}
