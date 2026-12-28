import { useState, useEffect, useRef } from 'react'
import ReportRecipeModal from './ReportRecipeModal.jsx'
import { MACRO_COLORS, MacroBar } from './shared/MacroBar.jsx'
import SourcesLink from './shared/SourcesLink.jsx'
import { topicsForGoals } from '../data/healthGoals.js'
import { useI18n } from '../i18n/index.jsx'
import { dietLabel, restrictionsNotice } from '../recipeText.js'
import ShareActions from './shared/ShareActions.jsx'
import ServingsPicker from './shared/ServingsPicker.jsx'
import { baseServingsOf, currentServingsOf, canScale, scalingNotes } from '../servings.js'

export default function ResultsScreen({
  imageStatus = 'idle', onRetryImage, result, onSave, onShoppingList, onStartOver, savedRecipes, shareUrl = null, onCreateShareLink, onStopSharing, onViewReferences, onChangeServings }) {
  const { t, lang } = useI18n()
  const [saved, setSaved] = useState(() => savedRecipes?.some(r => r.id === result?.id))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const shareRef = useRef(null)
  const [activeTab, setActiveTab] = useState('recipe')
  // Ingredient edits are kept as "rows removed from the recipe" + "items added",
  // so changing servings rescales the recipe's rows underneath the edits. With no
  // edits the list is exactly the recipe's, so saving never triggers a re-sync.
  const [removedRows, setRemovedRows] = useState(() => new Set())
  const [addedItems, setAddedItems] = useState([])
  const [newIngredient, setNewIngredient] = useState('')
  const [ingredientsModified, setIngredientsModified] = useState(false)
  const [userNotes, setUserNotes] = useState('')
  const [imageReady, setImageReady] = useState(false)
  const [imgBroken, setImgBroken] = useState(false)
  const [showReport, setShowReport] = useState(false)

  // Reset image state and ingredient edits when a different recipe loads
  // (saving gives the recipe its saved id; the saved copy already holds the edits).
  useEffect(() => {
    setImageReady(false); setImgBroken(false)
    setRemovedRows(new Set()); setAddedItems([]); setIngredientsModified(false)
  }, [result?.id])

  const recipeRows = result?.transformedRecipe?.ingredients || []
  const rows = [
    ...recipeRows.map((ing, i) => ({ ing, key: `r${i}`, row: i })).filter(r => !removedRows.has(r.row)),
    ...addedItems.map((ing, j) => ({ ing, key: `a${j}`, added: j })),
  ]
  const ingredients = rows.map(r => r.ing)

  const removeIngredient = (r) => {
    if (r.added != null) setAddedItems(prev => prev.filter((_, j) => j !== r.added))
    else setRemovedRows(prev => new Set(prev).add(r.row))
    setIngredientsModified(true)
  }

  const addIngredient = () => {
    const text = newIngredient.trim()
    if (!text) return
    setAddedItems(prev => [...prev, { item: text, amount: '' }])
    setNewIngredient('')
    setIngredientsModified(true)
  }

  if (!result) return null

  const baseServings = baseServingsOf(result)
  const servingsNow = currentServingsOf(result)
  const scalable = !!onChangeServings && canScale(result)
  const notes = scalingNotes(result)

  const { transformedRecipe, originalName, ingredientSwaps, caloriesBefore, caloriesAfter, macros, whyTheseSwaps, encouragement, diets } = result

  const calSaved = caloriesBefore - caloriesAfter
  const sourceTopics = topicsForGoals(diets || [])
  const restrictions = restrictionsNotice(lang, result.appliedRestrictions)
  const calPct = caloriesBefore > 0 ? Math.round((Math.abs(calSaved) / caloriesBefore) * 100) : 0

  const handleSave = async () => {
    setSaving(true)
    setSaveError('')
    try {
      await onSave(ingredients)
      setSaved(true)
    } catch (e) {
      setSaveError(e.message || t('results.saveError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="animate-in">
      {/* Header */}
      <div className="screen-header">
        <button
          className="back-btn"
          onClick={onStartOver}
          aria-label={t('results.backAria')}
          style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 15, fontWeight: 700, width: 'auto', minWidth: 44, padding: '0 10px' }}
        >
          <span>←</span>
          <span>{t('results.home')}</span>
        </button>
        <h1>{transformedRecipe?.name || t('results.defaultName')}</h1>
        <button className="btn-icon btn" data-testid="header-share" onClick={() => shareRef.current?.share()} title={t('results.share.share')} aria-label={t('share.shareRecipe')} style={{ background: 'transparent' }}>
          ↑
        </button>
      </div>

      {/* Hero image — skeleton while generating, fades in when ready */}
      {result.imagePrompt && (
        <div style={{ position: 'relative', width: '100%', height: 260, overflow: 'hidden', background: 'var(--gray-100)' }}>
          {!imageReady && (imageStatus === 'failed' || imgBroken || (!result.imageUrl && imageStatus !== 'loading')) ? (
            <div role="alert" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16, textAlign: 'center' }}>
              <div style={{ fontSize: 36 }}>🍽️</div>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
                {t('results.image.failed')}
              </p>
              <button className="btn btn-secondary" data-testid="retry-image" onClick={() => { setImgBroken(false); onRetryImage?.() }}>
                {t('results.image.retry')}
              </button>
            </div>
          ) : (!result.imageUrl || !imageReady) && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <div style={{ fontSize: 36 }}>🍽️</div>
              <p style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
                {result.imageUrl ? t('results.image.loading') : t('results.image.preparing')}
              </p>
              <div className="loading-dots" style={{ transform: 'scale(0.65)' }}><span /><span /><span /></div>
            </div>
          )}
          {result.imageUrl && (
            <>
              <img
                key={result.imageUrl}
                src={result.imageUrl}
                alt={transformedRecipe?.name}
                onLoad={() => { setImageReady(true); setImgBroken(false) }}
                onError={() => setImgBroken(true)}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: imageReady ? 1 : 0, transition: 'opacity 0.5s ease' }}
              />
              {imageReady && (
                <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '28px 12px 10px', background: 'linear-gradient(transparent, rgba(0,0,0,0.45))', fontSize: 13, color: 'rgba(255,255,255,0.8)', fontWeight: 500, textAlign: 'center', letterSpacing: 0.4 }}>
                  {t('results.image.createdWith')}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Encouragement */}
      {encouragement && (
        <div style={{ padding: '12px 16px 0', animation: 'fadeUp 0.4s 0.1s ease both', opacity: 0, animationFillMode: 'forwards' }}>
          <div style={{ background: 'linear-gradient(135deg, var(--green-pale), #F9FBE7)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 'var(--radius)', padding: '12px 14px', fontSize: 16, color: 'var(--text-secondary)', fontStyle: 'italic', lineHeight: 1.5 }}>
            ✨ {encouragement}
          </div>
        </div>
      )}

      {/* Before / After comparison */}
      <div className="results-comparison">
        <div className="compare-card before">
          <div className="compare-label">{t('results.compare.before')}</div>
          <div className="compare-name">{originalName || t('results.compare.originalName')}</div>
          <div className="compare-cal">{caloriesBefore}</div>
          <div className="compare-cal-label">{t('results.compare.caloriesEst')}</div>
        </div>
        <div className="compare-card after">
          <div className="compare-after-badge">{t('results.compare.new')}</div>
          <div className="compare-label">{t('results.compare.after')}</div>
          <div className="compare-name">{transformedRecipe?.name}</div>
          <div className="compare-cal">{caloriesAfter}</div>
          <div className="compare-cal-label">{t('results.compare.caloriesEst')}</div>
          {calSaved > 0 && (
            <div className="compare-saved">{t('results.compare.lessAbout', { cal: calSaved, pct: calPct })}</div>
          )}
          {calSaved < 0 && (
            <div className="compare-saved" style={{ background: '#FFF3E0', borderColor: '#FFB74D', color: '#E65100' }}>
              {t('results.compare.moreAbout', { cal: Math.abs(calSaved) })}
            </div>
          )}
        </div>
      </div>

      {/* AI notice + how values are estimated */}
      <div style={{ padding: '0 16px 10px', display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
        <p style={{ flex: 1, minWidth: 180, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5, margin: 0 }}>
          {t('results.aiNotice')}
        </p>
        <SourcesLink
          compact
          label={t('results.howWeEstimate')}
          title={t('results.howTitle')}
          topics={['nutrition-estimates']}
          showMethodology
          onViewAll={onViewReferences}
        />
      </div>

      {/* Applied restrictions (older recipes have none) */}
      {restrictions && (
        <div role="note" style={{ margin: '0 16px 12px', padding: '10px 12px', background: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: 10, fontSize: 14, color: '#78350F', lineHeight: 1.5 }}>
          <strong>{restrictions.avoid}</strong> {restrictions.check}
        </div>
      )}

      {/* Diet badges */}
      {diets?.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 16px 16px' }}>
          {diets.map(d => <span key={d} className="badge badge-green">{dietLabel(lang, d)}</span>)}
        </div>
      )}

      {/* Share Recipe · Copy Full Recipe · Share Recipe Image — no save required.
          Shares the recipe as generated (or as saved): ingredient edits are only
          reconciled with the instructions when the recipe is saved. */}
      <ShareActions
        ref={shareRef}
        recipe={result}
        mode="owner"
        shareUrl={shareUrl}
        onCreateLink={() => onCreateShareLink?.(result)}
        onStopSharing={() => onStopSharing?.(result)}
      />

      <div className="divider" />

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--gray-200)', position: 'sticky', top: 'var(--header-h)', zIndex: 10, background: 'white' }}>
        {[['recipe', '📋', 'results.tab.recipe'], ['swaps', '🔄', 'results.tab.swaps'], ['macros', '📊', 'results.tab.macros']].map(([tab, icon, labelKey]) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              flex: 1, padding: '12px 0', background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 15, fontWeight: 600, fontFamily: 'var(--font)',
              color: activeTab === tab ? 'var(--green-dark)' : 'var(--text-muted)',
              borderBottom: activeTab === tab ? '2px solid var(--green)' : '2px solid transparent',
              marginBottom: -1, transition: 'all 0.15s'
            }}
          >
            {icon} {t(labelKey)}
          </button>
        ))}
      </div>

      {/* Tab: Recipe */}
      {activeTab === 'recipe' && (
        <div className="animate-in">
          {transformedRecipe?.servings && (
            <div style={{ display: 'flex', gap: 16, padding: '14px 16px', background: 'var(--gray-50)', borderBottom: '1px solid var(--gray-200)' }}>
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{transformedRecipe.servings}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t('results.servings')}</div>
              </div>
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{transformedRecipe.prepTime || '—'}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t('results.prep')}</div>
              </div>
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{transformedRecipe.cookTime || '—'}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t('results.cook')}</div>
              </div>
            </div>
          )}

          {/* Servings: rescale on the device — free, no new recipe generated. */}
          {scalable && (
            <div style={{ padding: '16px 16px 0' }}>
              <ServingsPicker
                value={servingsNow}
                onChange={onChangeServings}
                extraOption={baseServings}
                title={t('servings.adjustTitle')}
                hint={t('servings.adjustHint')}
                testId="results-servings"
              />
            </div>
          )}

          <div className="recipe-section">
            <p className="section-title">🛒 {t('results.ingredients')}</p>
            <div className="ingredient-list">
              {rows.map((r) => { const ing = r.ing; return (
                <div key={r.key} className="ingredient-item" style={{ display: 'flex', alignItems: 'flex-start' }}>
                  <div className="ingredient-dot" />
                  <span className="ingredient-amount">{ing.amount}</span>
                  <div style={{ flex: 1 }}>
                    <span className="ingredient-name">{ing.item}</span>
                    {ing.note && <div className="ingredient-note">← {ing.note}</div>}
                  </div>
                  <button
                    onClick={() => removeIngredient(r)}
                    aria-label={t('results.removeAria', { item: ing.item })}
                    style={{
                      flexShrink: 0, marginLeft: 8, width: 32, height: 32,
                      border: 'none', borderRadius: '50%', background: 'var(--gray-200)',
                      color: 'var(--text-muted)', cursor: 'pointer', fontSize: 16,
                      lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    ×
                  </button>
                </div>
              )})}
            </div>

            {/* Rescaled recipe: where the amounts came from + kitchen guidance. */}
            {scalable && servingsNow !== baseServings && (
              <div role="note" data-testid="servings-notes" style={{ marginTop: 12, padding: '12px 14px', background: 'var(--gray-50)', border: '1px solid var(--gray-200)', borderRadius: 10, fontSize: 17, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                <p style={{ margin: '0 0 6px', fontWeight: 700 }}>
                  {baseServings === 1 ? t('servings.scaledFromOne') : t('servings.scaledFrom', { base: baseServings })}
                </p>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {notes.map(k => <li key={k}>{t(k)}</li>)}
                  <li>{t('servings.nutritionSame')}</li>
                </ul>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input
                type="text"
                value={newIngredient}
                onChange={e => setNewIngredient(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addIngredient()}
                placeholder={t('results.addPlaceholder')}
                style={{
                  flex: 1, padding: '8px 12px', border: '1px solid var(--gray-200)',
                  borderRadius: 8, fontSize: 15, fontFamily: 'var(--font)',
                  color: 'var(--text-primary)', outline: 'none',
                }}
              />
              <button
                onClick={addIngredient}
                disabled={!newIngredient.trim()}
                style={{
                  padding: '8px 14px', border: 'none', borderRadius: 8,
                  background: 'var(--green)', color: 'white', fontSize: 15,
                  fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font)',
                  opacity: newIngredient.trim() ? 1 : 0.45,
                }}
              >
                {t('results.add')}
              </button>
            </div>

            {ingredientsModified && (
              <div style={{
                marginTop: 14, padding: '12px 14px',
                background: '#FFFBEB', border: '1px solid #FCD34D',
                borderRadius: 10,
              }}>
                <p style={{ fontSize: 15, fontWeight: 700, color: '#92400E', marginBottom: 4 }}>
                  📝 {t('results.headsUp')}
                </p>
                <p style={{ fontSize: 15, color: '#78350F', lineHeight: 1.5, marginBottom: 10 }}>
                  {t('results.modifiedNote')}
                </p>
                <textarea
                  value={userNotes}
                  onChange={e => setUserNotes(e.target.value)}
                  placeholder={t('results.notesPlaceholder')}
                  rows={3}
                  style={{
                    width: '100%', padding: '8px 10px', border: '1px solid #FCD34D',
                    borderRadius: 8, fontSize: 15, fontFamily: 'var(--font)',
                    color: 'var(--text-primary)', background: 'white',
                    resize: 'vertical', outline: 'none', boxSizing: 'border-box',
                  }}
                />
              </div>
            )}
          </div>

          <div className="recipe-section">
            <p className="section-title">👨‍🍳 {t('results.instructions')}</p>
            <div className="instructions-list">
              {transformedRecipe?.instructions?.map((step, i) => (
                <div key={i} className="instruction-item">
                  <div className="instruction-num">{i + 1}</div>
                  <p>{step}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Swaps */}
      {activeTab === 'swaps' && (
        <div className="animate-in">
          <div className="section">
            <p className="section-label">{t('results.swapsLabel')}</p>
            <div className="swaps-list">
              {ingredientSwaps?.map((swap, i) => (
                <div key={i} className="swap-item">
                  <div className="swap-items-row">
                    <span className="swap-original">{swap.original}</span>
                    <span className="swap-arrow">→</span>
                    <span className="swap-new">{swap.swapped}</span>
                  </div>
                  <span className="swap-reason">{swap.reason}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="divider" />

          <div className="section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
              <p className="section-title" style={{ margin: 0 }}>💡 {t('results.whySwaps')}</p>
              <SourcesLink
                compact
                topics={sourceTopics}
                title={t('results.sourcesTitleFor', { goals: (diets && diets.length) ? diets.map(d => dietLabel(lang, d)).join(', ') : t('results.nutritionGuidance') })}
                intro={t('results.sourcesIntro')}
                onViewAll={onViewReferences}
              />
            </div>
            <div className="why-box">{whyTheseSwaps}</div>
          </div>
        </div>
      )}

      {/* Tab: Macros */}
      {activeTab === 'macros' && (
        <div className="animate-in">
          <div style={{ padding: '16px 16px 8px', background: 'var(--gray-50)', margin: '0 16px', borderRadius: 'var(--radius)', border: '1px solid var(--gray-200)', marginTop: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--gray-700)' }}>{caloriesBefore}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t('results.macrosBefore')}</div>
              </div>
              <div style={{ fontSize: 24, color: 'var(--green)', alignSelf: 'center', fontWeight: 800 }}>→</div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--green-dark)' }}>{caloriesAfter}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{t('results.macrosAfter')}</div>
              </div>
            </div>
          </div>

          <div className="section" style={{ marginTop: 8 }}>
            <p className="section-label" style={{ marginBottom: 6 }}>
              {t('results.legend')}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
              <SourcesLink
                compact
                label={t('results.howSources')}
                title={t('results.howTitle')}
                topics={['nutrition-estimates', ...sourceTopics.filter(topic => topic !== 'nutrition-estimates')]}
                showMethodology
                onViewAll={onViewReferences}
              />
            </div>
            <div className="macros-grid">
              <MacroBar label={t('results.macro.protein')} before={macros?.before?.protein || 0} after={macros?.after?.protein || 0} color={MACRO_COLORS.protein} />
              <MacroBar label={t('results.macro.carbs')} before={macros?.before?.carbs || 0} after={macros?.after?.carbs || 0} color={MACRO_COLORS.carbs} />
              <MacroBar label={t('results.macro.fat')} before={macros?.before?.fat || 0} after={macros?.after?.fat || 0} color={MACRO_COLORS.fat} />
              <MacroBar label={t('results.macro.fiber')} before={macros?.before?.fiber || 0} after={macros?.after?.fiber || 0} color={MACRO_COLORS.fiber} />
            </div>
          </div>
        </div>
      )}

      {/* Disclaimer badge */}
      <div className="disclaimer-badge" style={{ margin: '8px 16px' }}>
        <span className="disclaimer-badge-icon">⚕️</span>
        <p>{t('results.healthDisclaimer')}{' '}
          {onViewReferences && (
            <button type="button" onClick={onViewReferences} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--green-dark)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontSize: 14, fontFamily: 'var(--font)' }}>
              {t('results.sourcesRefs')}
            </button>
          )}
        </p>
      </div>

      {/* Action buttons */}
      <div className="action-buttons">
        {saveError && (
          <div className="error-msg" style={{ marginBottom: 10 }}>
            <span className="error-icon">⚠️</span>
            <span>{saveError}</span>
          </div>
        )}
        <button
          className={`btn ${saved ? 'btn-secondary' : 'btn-primary'}`}
          onClick={handleSave}
          disabled={saved || saving}
        >
          {saving ? <><div className="spinner" /> {t('results.saving')}</> : saved ? t('results.saved') : t('results.save')}
        </button>

        <div className="btn-row">
          <button className="btn btn-outline" onClick={onShoppingList}>
            {t('results.shoppingList')}
          </button>
        </div>

        <button className="btn btn-ghost" onClick={onStartOver}>
          {t('results.another')}
        </button>

        <button
          className="btn btn-ghost"
          onClick={() => setShowReport(true)}
          style={{ color: 'var(--text-muted)', fontSize: 15 }}
        >
          {t('results.report')}
        </button>
      </div>

      {showReport && (
        <ReportRecipeModal
          recipeName={transformedRecipe?.name || t('results.defaultName')}
          recipeId={result?.id != null ? String(result.id) : ''}
          onClose={() => setShowReport(false)}
        />
      )}

      <div className="footer-disclaimer">
        <p>{t('results.footer')}</p>
      </div>
    </div>
  )
}
