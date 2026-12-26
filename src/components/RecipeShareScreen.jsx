// Public recipe page: /recipe/<link id>. No sign-in, no app download.
// Data comes from /api/public-recipe, which returns display fields only
// (src/publicRecipe.js) — never the owner's account, allergies, health goals,
// original text or AI notes written for them.
import SourcesLink from './shared/SourcesLink.jsx'
import ShareActions from './shared/ShareActions.jsx'
import { topicsForGoals } from '../data/healthGoals.js'
import { useI18n } from '../i18n/index.jsx'
import { dietLabel } from '../recipeText.js'
import { apiUrl } from '../apiBase'
import { isShareId, publicRecipeUrl } from '../publicRecipe.js'
import { useState, useEffect } from 'react'

export async function fetchPublicRecipe(recipeId, fetchImpl = fetch) {
  if (!isShareId(recipeId)) return null
  try {
    const res = await fetchImpl(apiUrl(`/api/public-recipe?id=${encodeURIComponent(recipeId)}`), { headers: { Accept: 'application/json' } })
    if (!res.ok) return null
    const body = await res.json()
    return body?.recipe || null
  } catch {
    return null
  }
}

const MACROS = ['protein', 'carbs', 'fat', 'fiber']

export default function RecipeShareScreen({ recipeId, onSignUp, onLogin, initialRecipe = null }) {
  const { t, lang } = useI18n()
  const [recipe, setRecipe] = useState(initialRecipe)
  const [status, setStatus] = useState(initialRecipe ? 'ready' : 'loading')   // loading | ready | notFound
  const [activeTab, setActiveTab] = useState('recipe')

  useEffect(() => {
    if (initialRecipe) return
    let alive = true
    // Every id change starts from "loading" — a previous miss must never stick.
    setStatus('loading'); setRecipe(null)
    if (!recipeId) return () => { alive = false }   // id not known yet: keep loading
    fetchPublicRecipe(recipeId).then(r => {
      if (!alive) return
      if (r) { setRecipe(r); setStatus('ready') } else setStatus('notFound')
    })
    return () => { alive = false }
  }, [recipeId, initialRecipe])

  useEffect(() => {
    const name = recipe?.transformedRecipe?.name
    if (name && typeof document !== 'undefined') document.title = `${name} | Old2New`
  }, [recipe])

  if (status === 'loading') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', flexDirection: 'column', gap: 16 }}>
        <div style={{ fontSize: 48 }}>🌿</div>
        <div className="loading-dots"><span /><span /><span /></div>
      </div>
    )
  }

  if (status === 'notFound') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', padding: 24, textAlign: 'center' }}>
        <div style={{ fontSize: 56, marginBottom: 16 }}>🍽️</div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 10 }}>{t('share.notFoundTitle')}</h2>
        <p style={{ fontSize: 15, color: 'var(--text-muted)', marginBottom: 28 }}>{t('share.notFoundBody')}</p>
        <button className="btn btn-primary" onClick={onSignUp} style={{ maxWidth: 280, width: '100%' }}>
          {t('share.transformOwn')}
        </button>
      </div>
    )
  }

  const tr = recipe.transformedRecipe || {}
  const { ingredientSwaps = [], caloriesBefore, caloriesAfter, macros, diets = [] } = recipe
  const after = macros?.after
  const hasNutrition = caloriesAfter != null || (after && MACROS.some(k => after[k] != null))
  const url = publicRecipeUrl(recipeId)
  const name = tr.name || t('results.defaultName')
  const contentLang = recipe.language === 'es' ? 'es' : 'en'

  return (
    <div style={{ minHeight: '100vh', background: 'white', paddingBottom: 150 }}>

      {/* Brand bar */}
      <div style={{ background: 'linear-gradient(135deg, var(--green-pale), #F0FDF4)', borderBottom: '1px solid var(--green-light)', padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 22 }} aria-hidden="true">🌿</span>
        <div style={{ lineHeight: 1.15 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -0.3 }}>
            Old<span style={{ color: 'var(--amber)' }}>2</span><span style={{ color: 'var(--green)' }}>New</span> <span style={{ fontWeight: 700, color: 'var(--text-secondary, #475569)' }}>Healthy Recipes</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>{t('share.tagline')} · old2new.app</div>
        </div>
      </div>

      {/* Hero */}
      {recipe.imageUrl && (
        <div style={{ width: '100%', aspectRatio: '4 / 3', maxHeight: 420, overflow: 'hidden', background: 'var(--gray-100)' }}>
          <img src={recipe.imageUrl} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        </div>
      )}

      {/* Title */}
      <div style={{ padding: '18px 16px 6px' }} lang={contentLang}>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -0.6, lineHeight: 1.2, margin: '0 0 8px' }}>{name}</h1>
        {diets.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {diets.map(d => <span key={d} className="badge badge-green">{dietLabel(lang, d)}</span>)}
          </div>
        )}
      </div>

      {/* Servings / times */}
      {(tr.servings || tr.prepTime || tr.cookTime) && (
        <div style={{ display: 'flex', gap: 12, margin: '10px 16px 0', padding: '12px 8px', background: 'var(--gray-50)', borderRadius: 14 }}>
          {[['share.servings', tr.servings], ['share.prep', tr.prepTime], ['share.cook', tr.cookTime]].filter(([, v]) => v).map(([label, val]) => (
            <div key={label} style={{ textAlign: 'center', flex: 1 }}>
              <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text-primary)' }}>{val}</div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, textTransform: 'uppercase', letterSpacing: 0.4 }}>{t(label)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Share / copy */}
      <ShareActions recipe={recipe} mode="public" shareUrl={url} />

      {/* Nutrition */}
      {hasNutrition && (
        <div data-testid="public-nutrition" style={{ margin: '4px 16px 0', padding: '14px 14px 10px', border: '1px solid var(--gray-200)', borderRadius: 14 }}>
          <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 10px' }}>{t('share.nutritionTitle')}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(54px, 1fr))', gap: 6 }}>
            {caloriesAfter != null && (
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--green-dark)' }}>{caloriesAfter}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('share.caloriesLabel')}</div>
              </div>
            )}
            {after && MACROS.filter(k => after[k] != null).map(k => (
              <div key={k} style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{after[k]} g</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t(`results.macro.${k}`)}</div>
              </div>
            ))}
          </div>
          {caloriesBefore != null && caloriesAfter != null && caloriesBefore > caloriesAfter && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '10px 0 0', textAlign: 'center' }}>{t('share.originalCal', { cal: caloriesBefore })}</p>
          )}
          <p style={{ fontSize: 11, color: 'var(--text-muted)', margin: '6px 0 0', textAlign: 'center' }}>{t('share.estimateNote')}</p>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--gray-200)', position: 'sticky', top: 0, zIndex: 10, background: 'white', marginTop: 14 }}>
        {[['recipe', t('share.recipeTab')], ...(ingredientSwaps.length ? [['swaps', t('share.swapsTab')]] : [])].map(([tab, label]) => (
          <button key={tab} onClick={() => setActiveTab(tab)} style={{
            flex: 1, padding: '12px 0', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, fontFamily: 'var(--font)',
            color: activeTab === tab ? 'var(--green-dark)' : 'var(--text-muted)',
            borderBottom: activeTab === tab ? '2px solid var(--green)' : '2px solid transparent', marginBottom: -1,
          }}>{label}</button>
        ))}
      </div>

      {activeTab === 'recipe' && (
        <div className="animate-in" lang={contentLang}>
          {tr.ingredients?.length > 0 && (
            <div className="recipe-section">
              <p className="section-title">🛒 {t('results.ingredients')}</p>
              <div className="ingredient-list">
                {tr.ingredients.map((ing, i) => (
                  <div key={i} className="ingredient-item">
                    <div className="ingredient-dot" />
                    <span className="ingredient-amount">{ing.amount}</span>
                    <div style={{ flex: 1 }}>
                      <span className="ingredient-name">{ing.item}</span>
                      {ing.note && <div className="ingredient-note">← {ing.note}</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="divider" />
          {tr.instructions?.length > 0 && (
            <div className="recipe-section">
              <p className="section-title">👨‍🍳 {t('results.instructions')}</p>
              <div className="instructions-list">
                {tr.instructions.map((step, i) => (
                  <div key={i} className="instruction-item">
                    <div className="instruction-num">{i + 1}</div>
                    <p>{step}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'swaps' && (
        <div className="animate-in section" lang={contentLang}>
          <p className="section-label">{t('share.swapsTitle')}</p>
          <div className="swaps-list">
            {ingredientSwaps.map((swap, i) => (
              <div key={i} className="swap-item">
                <div className="swap-items-row">
                  <span className="swap-original">{swap.original}</span>
                  <span className="swap-arrow">→</span>
                  <span className="swap-new">{swap.swapped}</span>
                </div>
                {swap.reason && <span className="swap-reason">{swap.reason}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="disclaimer-badge" style={{ margin: '8px 16px' }}>
        <span className="disclaimer-badge-icon">⚕️</span>
        <p>{t('share.perServing')} {t('results.healthDisclaimer')}</p>
      </div>
      <div style={{ padding: '0 16px 16px' }}>
        <SourcesLink label={t('share.sourcesLabel')} title={t('share.sourcesTitle')} topics={topicsForGoals(diets)} showMethodology />
      </div>

      {/* Invitation (sticky, compact) */}
      <div className="share-cta-bar" style={{ position: 'fixed', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 430, boxSizing: 'border-box', background: 'white', borderTop: '1px solid var(--gray-200)', padding: '10px 16px calc(14px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 6, zIndex: 20 }}>
        <p style={{ fontSize: 13, color: 'var(--text-secondary, #475569)', textAlign: 'center', margin: 0 }}>
          <strong>{t('share.ctaTitle')}</strong> {t('share.ctaBody')}
        </p>
        <button className="btn btn-primary" onClick={onSignUp} style={{ fontSize: 15 }}>{t('share.cta')}</button>
        <button onClick={onLogin} style={{ background: 'none', border: 'none', fontSize: 12.5, color: 'var(--text-muted)', cursor: 'pointer', fontWeight: 600 }}>
          {t('share.signIn')}
        </button>
      </div>
    </div>
  )
}
