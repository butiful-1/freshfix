import SourcesLink from './shared/SourcesLink.jsx'
import { HEALTH_GOALS, topicsForGoals } from '../data/healthGoals.js'
import { useI18n } from '../i18n/index.jsx'
import LanguageSwitcher from '../i18n/LanguageSwitcher.jsx'
import ServingsPicker from './shared/ServingsPicker.jsx'
import RecipeCardScan from './shared/RecipeCardScan.jsx'

const DIETS = [
  { id: 'GLP-1 Friendly', labelKey: 'diets.glp1.label', icon: '💊' },
  { id: 'Keto', labelKey: 'diets.keto.label', icon: '🥑' },
  { id: 'Mediterranean', labelKey: 'diets.mediterranean.label', icon: '🫒' },
  { id: 'High Protein', labelKey: 'diets.highProtein.label', icon: '💪' },
  { id: 'Low Sugar', labelKey: 'diets.lowSugar.label', icon: '🍬' },
  { id: 'Low Calorie', labelKey: 'diets.lowCalorie.label', icon: '🔥' },
  { id: 'Diabetic Friendly', labelKey: 'diets.diabetic.label', icon: '❤️' },
]

const DIET_EMOJI = { 'GLP-1 Friendly': '💊', Keto: '🥑', Mediterranean: '🫒', 'High Protein': '💪', 'Low Sugar': '🍬', 'Low Calorie': '🔥', 'Diabetic Friendly': '❤️' }

export default function HomeScreen({
  recipeInput, onRecipeChange,
  selectedDiets, onDietToggle,
  onTransform, isLoading, error,
  savedRecipes, onViewSaved,
  plan, swapUsage, onUpgrade, transformLimit,
  dietaryPreferences, onWhatSoundsGood, isTWA, showUpgrade,
  healthGoal, onHealthGoalChange, onViewReferences,
  servings, onServingsChange,
  canScan = false,
}) {
  // Upgrade controls: web always; iOS native via Apple IAP (showUpgrade);
  // Android TWA never (no Play Billing).
  const { t } = useI18n()
  const dietLabel = id => { const d = DIETS.find(x => x.id === id); return d ? t(d.labelKey) : id }
  const canUpgrade = showUpgrade ?? !isTWA
  const canTransform = recipeInput.trim().length > 0 && (selectedDiets.length > 0 || healthGoal.trim().length > 0) && !isLoading
  const recent = savedRecipes.slice(0, 3)
  const swapsUsed = swapUsage?.count || 0
  const activePrefCount = Object.entries(dietaryPreferences || {}).filter(([k, v]) =>
    k === 'custom' ? v?.trim() : v
  ).length
  const swapsLeft = transformLimit !== undefined ? Math.max(0, transformLimit - swapsUsed) : null
  const atLimit = transformLimit !== undefined && swapsLeft === 0
  const isLifetime = false

  return (
    <div className="animate-in">
      {/* Header */}
      <div className="home-header">
        <div className="header-logo">
          <div className="header-logo-icon">🌿</div>
          <span className="header-logo-text">Old<span style={{color:'var(--amber)'}}>2</span><span>New</span></span>
        </div>
      </div>

      <div className="home-inner">
        <div style={{ marginBottom: 14 }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: '#6B7280', margin: '0 0 6px', textAlign: 'center' }}>
            {t('language.settingsLabel')}
          </p>
          <LanguageSwitcher label={false} compact />
        </div>

        <p className="home-label">{t('home.transformTitle')}</p>
        <p className="home-sub">{t('home.transformSub')}</p>

        <textarea
          className="home-textarea"
          placeholder={t('home.recipePlaceholder')}
          aria-label={t('home.recipeInputLabel')}
          value={recipeInput}
          onChange={e => onRecipeChange(e.target.value)}
          disabled={isLoading}
          rows={5}
        />

        {/* Recipe-card photo → text in the box above, for the customer to check first. */}
        {canScan && (
          <RecipeCardScan currentText={recipeInput} onText={onRecipeChange} disabled={isLoading} />
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <p className="diet-section-label" style={{ margin: 0 }}>
            <span>🎯</span> {t('home.howTransform')}
          </p>
          <SourcesLink
            compact
            label={t('home.whatThesMean')}
            title={t('home.goalsTitle')}
            topics={topicsForGoals(selectedDiets.length ? selectedDiets : HEALTH_GOALS.map(g => g.id))}
            intro={(selectedDiets.length ? HEALTH_GOALS.filter(g => selectedDiets.includes(g.id)) : HEALTH_GOALS).map(g => `${g.icon} ${t(g.labelKey)}: ${t(g.definitionKey)}`).join('\n\n')}
            onViewAll={onViewReferences}
            style={{ whiteSpace: 'nowrap' }}
          />
        </div>

        <div className="home-diet-grid">
          {DIETS.map(diet => (
            <button
              key={diet.id}
              type="button"
              className={`diet-btn ${selectedDiets.includes(diet.id) ? 'selected' : ''}`}
              onClick={() => onDietToggle(diet.id)}
              disabled={isLoading}
            >
              <span className="diet-icon">{diet.icon}</span>
              <span className="diet-label">{t(diet.labelKey)}</span>
            </button>
          ))}
        </div>

        <label className="diet-section-label" htmlFor="health-goal-input">
          {t('home.goalLabel')}
        </label>
        <input
          id="health-goal-input"
          type="text"
          placeholder={t('home.goalPlaceholder')}
          value={healthGoal}
          onChange={e => onHealthGoalChange(e.target.value)}
          disabled={isLoading}
          style={{ marginBottom: 6 }}
        />
        <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 12px' }}>
          {t('home.inputHelp')}
        </p>

        {activePrefCount > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 12px', marginBottom: 8,
            background: 'var(--amber-pale)', border: '1px solid #FCD34D',
            borderRadius: 10, fontSize: 15, color: 'var(--amber-dark)',
          }}>
            <span>🔒</span>
            <span style={{ fontWeight: 600 }}>
              {activePrefCount === 1 ? t('home.restrictionsOne', { count: activePrefCount }) : t('home.restrictionsMany', { count: activePrefCount })}
            </span>
          </div>
        )}

        {/* How many servings? (1 / 2 / 4 / 6) — the recipe is written for this. */}
        {onServingsChange && (
          <ServingsPicker value={servings} onChange={onServingsChange} disabled={isLoading} />
        )}

        {error && (
          <div className="error-msg mb-12">
            <span className="error-icon">⚠️</span>
            <span>{error}</span>
          </div>
        )}

        {/* Usage indicator */}
        {transformLimit !== undefined && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '10px 14px', borderRadius: 12, marginBottom: 12,
            background: atLimit ? 'var(--red-bg)' : 'var(--green-pale)',
            border: `1px solid ${atLimit ? '#FFCDD2' : 'var(--green-light)'}`,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 16 }}>{atLimit ? '🔒' : '💡'}</span>
              <span style={{ fontSize: 15, fontWeight: 600, color: atLimit ? 'var(--red)' : 'var(--green-dark)' }}>
                {atLimit
                  ? t('home.remainingNone', { limit: transformLimit })
                  : swapsLeft === 1
                    ? t('home.remainingOne', { left: swapsLeft, limit: transformLimit })
                    : t('home.remainingMany', { left: swapsLeft, limit: transformLimit })
                }
              </span>
            </div>
            {canUpgrade && (
              <button
                onClick={onUpgrade}
                style={{
                  fontSize: 14, fontWeight: 700, color: 'white',
                  background: atLimit ? 'var(--red)' : 'var(--green)',
                  border: 'none', borderRadius: 10, padding: '4px 10px', cursor: 'pointer',
                }}
              >
                {t('home.upgrade')}
              </button>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
        <button
          className="btn btn-primary transform-btn"
          style={{ flex: 1 }}
          onClick={onTransform}
          disabled={!canTransform}
        >
          {isLoading ? (
            <>
              <div className="spinner" />
              {t('home.transforming')}
            </>
          ) : (
            <>{t('home.transformBtn')}</>
          )}
        </button>
        </div>

        {selectedDiets.length === 0 && healthGoal.trim().length === 0 && recipeInput.trim().length > 0 && (
          <p style={{ fontSize: 15, color: 'var(--text-muted)', textAlign: 'center', marginTop: 6 }}>
            {t('home.selectPref')}
          </p>
        )}
        {atLimit && canUpgrade && (
          <p style={{ fontSize: 15, color: 'var(--red)', textAlign: 'center', marginTop: 6 }}>
            {t('home.upgradeMore')}{' '}
            <button onClick={onUpgrade} style={{ background: 'none', border: 'none', color: 'var(--red)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', fontSize: 15 }}>
              {t('home.viewPlans')}
            </button>
          </p>
        )}
      </div>

      <div style={{ padding: '0 20px', marginBottom: 4 }}>
        <button
          type="button"
          onClick={onWhatSoundsGood}
          disabled={isLoading}
          style={{
            width: '100%', padding: '13px 20px', borderRadius: 14,
            border: '1.5px solid var(--green)', background: 'var(--green-pale)',
            color: 'var(--green-dark)', fontSize: 17, fontWeight: 700,
            cursor: isLoading ? 'not-allowed' : 'pointer', fontFamily: 'var(--font)',
          }}
        >
          {t('home.whatSoundsGood')}
        </button>
      </div>

      {/* Recent swaps */}
      <div className="recent-section">
        <div className="recent-header">
          <span className="recent-title">{t('home.recentTitle')}</span>
        </div>

        {recent.length === 0 ? (
          <div className="empty-recent">
            <div className="empty-recent-icon">🍽️</div>
            <p>{t('home.recentEmpty1')}<br />{t('home.recentEmpty2')}</p>
          </div>
        ) : (
          recent.map(recipe => (
            <div
              key={recipe.id}
              className="recent-card"
              onClick={() => onViewSaved(recipe)}
              role="button"
              tabIndex={0}
            >
              <div className="recent-card-icon">
                {DIET_EMOJI[recipe.diets?.[0]] || '🥗'}
              </div>
              <div className="recent-card-info">
                <div className="recent-card-name">
                  {recipe.transformedRecipe?.name || recipe.originalName || t('home.recentFallbackName')}
                </div>
                <div className="recent-card-meta">
                  {t('home.calShort', { cal: recipe.caloriesAfter })} · {recipe.diets?.slice(0, 2).map(dietLabel).join(', ')}
                </div>
              </div>
              <span className="recent-card-arrow">›</span>
            </div>
          ))
        )}
      </div>

      <div className="footer-disclaimer" style={{ marginTop: 16 }}>
        <p>{t('legal.shortDisclaimer')}{' '}
          {onViewReferences && <button type="button" onClick={onViewReferences} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--green-dark)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontSize: 13, fontFamily: 'var(--font)' }}>{t('home.sourcesRefs')}</button>}
        </p>
      </div>
    </div>
  )
}
