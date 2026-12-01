import useDocumentHead from '../seo/useDocumentHead.js'
import { recipeJsonLd, recipePageMeta, breadcrumbJsonLd } from '../seo/seoHelpers.js'
import { getPublicRecipeBySlug, SUPPORTED_HEALTH_GOALS, isPlaceholder } from '../data/publicRecipes.js'
import { PublicHeader, PublicFooter } from './shared/PublicPageChrome.jsx'
import RecipeResultTabs from './shared/RecipeResultTabs.jsx'
import { useI18n } from '../i18n/index.jsx'

const T   = '#111827'
const TM  = '#6B7280'
const GD  = '#16A34A'
const SF  = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const SRF = 'Georgia, "Times New Roman", serif'

// One reusable template, driven entirely by a record from
// src/data/publicRecipes.js. To add a new public transformation page, add a
// record to that file — this component and its route both pick it up
// automatically (see src/App.jsx path.startsWith('/recipes/') handling).
export default function PublicRecipePage({ slug, onSignUp, onLogin }) {
  const { t } = useI18n()
  const recipe = getPublicRecipeBySlug(slug)

  const meta = recipe ? recipePageMeta(recipe) : null
  useDocumentHead(recipe ? {
    title: meta.title,
    description: meta.description,
    canonical: meta.canonical,
    image: meta.image,
    jsonLd: [
      recipeJsonLd(recipe),
      breadcrumbJsonLd([
        { name: 'Home', url: '/' },
        { name: 'Recipes', url: '/recipes' },
        { name: recipe.title, url: `/recipes/${recipe.slug}` },
      ]),
    ],
  } : {})

  if (!recipe) {
    return (
      <div style={{ background: 'white', minHeight: '100vh', fontFamily: SF }}>
        <PublicHeader onSignUp={onSignUp} onLogin={onLogin} />
        <div style={{ padding: '96px 40px', textAlign: 'center' }}>
          <h1 style={{ fontFamily: SRF, fontSize: 32, color: T, marginBottom: 16 }}>{t('publicpages.recipe.notFound')}</h1>
          <p style={{ color: TM, marginBottom: 24 }}>{t('publicpages.recipe.notFoundBody')}</p>
          <a href="/recipes" style={{ color: GD, fontWeight: 600 }}>{t('publicpages.recipe.browseAll')}</a>
        </div>
        <PublicFooter />
      </div>
    )
  }

  const hasCalories = typeof recipe.caloriesBefore === 'number' && typeof recipe.caloriesAfter === 'number'
  const calSaved = hasCalories ? recipe.caloriesBefore - recipe.caloriesAfter : null
  const calPct = hasCalories && recipe.caloriesBefore > 0 ? Math.round((Math.abs(calSaved) / recipe.caloriesBefore) * 100) : null

  return (
    <div style={{ background: 'white', minHeight: '100vh', fontFamily: SF, overflowX: 'hidden' }}>
      <PublicHeader onSignUp={onSignUp} onLogin={onLogin} />

      <main style={{ maxWidth: 720, margin: '0 auto', padding: '0 0 40px' }}>
        {/* Breadcrumb */}
        <nav aria-label={t('publicpages.breadcrumb.label')} style={{ padding: '20px 20px 0' }}>
          <ol style={{ display: 'flex', flexWrap: 'wrap', gap: 6, listStyle: 'none', fontSize: 13, color: TM, fontFamily: SF }}>
            <li><a href="/" style={{ color: TM, textDecoration: 'none' }}>{t('publicpages.breadcrumb.home')}</a></li>
            <li aria-hidden="true">/</li>
            <li><a href="/recipes" style={{ color: TM, textDecoration: 'none' }}>{t('publicpages.chrome.recipes')}</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" style={{ color: T, fontWeight: 600 }}>{recipe.title}</li>
          </ol>
        </nav>

        {/* Title + health goal(s) */}
        <header style={{ padding: '20px 20px 0' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {(recipe.healthGoals || [recipe.healthGoal]).map(goal => (
              <span key={goal} style={{
                display: 'inline-block', fontSize: 11, fontWeight: 700, letterSpacing: 1,
                textTransform: 'uppercase', color: GD, background: 'var(--green-pale)',
                borderRadius: 20, padding: '4px 12px', fontFamily: SF,
              }}>
                {goal}
              </span>
            ))}
          </div>
          <h1 style={{
            fontFamily: SRF, fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 700,
            color: T, letterSpacing: -1, lineHeight: 1.1, marginBottom: 12,
          }}>
            {recipe.title}
          </h1>
        </header>

        {/* Hero image */}
        <div style={{ position: 'relative', margin: '20px 0', padding: '0 20px' }}>
          <img
            src={recipe.heroImage}
            alt={recipe.heroImageAlt}
            style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 12, display: 'block' }}
          />
          <div style={{
            position: 'absolute', bottom: 8, left: 28, padding: '5px 12px',
            background: 'rgba(0,0,0,0.55)', borderRadius: 20, fontSize: 12,
            color: 'white', fontWeight: 600, fontFamily: SF,
          }}>
            {t('publicpages.recipe.created')}
          </div>
        </div>

        {/* Intro */}
        <div style={{ padding: '0 20px' }}>
          {isPlaceholder(recipe.summary) ? (
            <p style={{ fontSize: 15, color: TM, fontStyle: 'italic' }}>
              {t('publicpages.recipe.introPending')}
            </p>
          ) : (
            <p style={{ fontSize: 17, color: TM, lineHeight: 1.75, fontFamily: SF }}>
              {recipe.summary}
            </p>
          )}
        </div>

        {/* Before / after comparison */}
        <h2 style={{ fontFamily: SRF, fontSize: 20, fontWeight: 700, color: T, padding: '28px 20px 0' }}>
          {t('publicpages.recipe.beforeAfter')}
        </h2>
        <div className="results-comparison">
          <div className="compare-card before">
            <div className="compare-label">{t('publicpages.recipe.before')}</div>
            <div className="compare-name">{recipe.originalTitle}</div>
            {recipe.originalRecipeUrl && (
              <a href={recipe.originalRecipeUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: TM }}>
                {t('publicpages.recipe.originalLink')}
              </a>
            )}
            {hasCalories ? (
              <>
                <div className="compare-cal">{recipe.caloriesBefore}</div>
                <div className="compare-cal-label">{t('publicpages.recipe.calEst')}</div>
              </>
            ) : (
              <div className="compare-cal-label">{t('publicpages.recipe.estSoon')}</div>
            )}
          </div>
          <div className="compare-card after">
            <div className="compare-after-badge">{t('publicpages.recipe.new')}</div>
            <div className="compare-label">{t('publicpages.recipe.after')}</div>
            <div className="compare-name">{recipe.title}</div>
            {hasCalories ? (
              <>
                <div className="compare-cal">{recipe.caloriesAfter}</div>
                <div className="compare-cal-label">{t('publicpages.recipe.calEst')}</div>
                {calSaved > 0 && (
                  <div className="compare-saved">{calPct !== null ? t('publicpages.recipe.calSavedPct', { n: calSaved, pct: calPct }) : t('publicpages.recipe.calSaved', { n: calSaved })}</div>
                )}
              </>
            ) : (
              <div className="compare-cal-label">{t('publicpages.recipe.estSoon')}</div>
            )}
          </div>
        </div>

        {/* CTA 1 */}
        <CtaBlock onSignUp={onSignUp} title={t('publicpages.recipe.cta1Title')} sub={t('publicpages.recipe.cta1Sub')} />

        {/* Tabs */}
        <h2 style={{ fontFamily: SRF, fontSize: 20, fontWeight: 700, color: T, padding: '36px 20px 0' }}>
          {t('publicpages.recipe.fullRecipe')}
        </h2>
        <RecipeResultTabs recipe={recipe} onSignUp={onSignUp} />

        {/* CTA 2 */}
        <div style={{ padding: '8px 20px 0' }}>
          <CtaBlock
            onSignUp={onSignUp}
            title={t('publicpages.recipe.cta2Title')}
            sub={t('publicpages.recipe.cta2Sub')}
            showGoals
          />
        </div>
      </main>

      <PublicFooter />
    </div>
  )
}

function CtaBlock({ onSignUp, title, sub, showGoals }) {
  const { t } = useI18n()
  return (
    <section style={{
      margin: '28px 20px 0', padding: '32px 24px', background: 'var(--green-bg, #F0FDF4)',
      border: '1px solid rgba(34,197,94,0.2)', borderRadius: 16, textAlign: 'center',
    }}>
      <h3 style={{ fontFamily: SRF, fontSize: 22, fontWeight: 700, color: T, marginBottom: 8, letterSpacing: -0.5 }}>
        {title}
      </h3>
      <p style={{ fontSize: 15, color: TM, lineHeight: 1.65, marginBottom: showGoals ? 18 : 22, fontFamily: SF }}>
        {sub}
      </p>
      {showGoals && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: 22 }}>
          {SUPPORTED_HEALTH_GOALS.map(goal => (
            <span key={goal} className="badge badge-green">{goal}</span>
          ))}
        </div>
      )}
      <button className="btn btn-primary" style={{ width: 'auto', padding: '15px 32px' }} onClick={onSignUp}>
        {t('publicpages.recipe.ctaButton')}
      </button>
      <p style={{ fontSize: 12.5, color: TM, marginTop: 10, fontFamily: SF }}>
        {t('publicpages.recipe.ctaNote')}
      </p>
    </section>
  )
}
