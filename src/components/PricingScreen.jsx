import { useEffect, useState } from 'react'
import { apiUrl } from '../apiBase'
import { apiFetch } from '../apiAuth.js'
import { planDisplayName } from '../iap/products.js'
import { useI18n } from '../i18n/index.jsx'
import { openExternal } from './shared/SourcesLink.jsx'
import { PLAN_LIMITS } from '../planLimits.js'

const FREE_LIMIT = PLAN_LIMITS.free
const MEMBER_LIMIT = PLAN_LIMITS.wellness
const PLAN_NAME_KEY = { wellness: 'pricing.plan.plus', family: 'pricing.plan.premium' }

// 2027: one paid plan for new customers (Old2New Membership, internal id
// 'wellness'). Premium ('family') is shown only to accounts that already have it,
// as their current plan, and is never offered for purchase.
export const PLANS = [
  {
    id: 'free',
    nameKey: 'pricing.plan.free',
    price: '$0',
    periodKey: 'pricing.period.forever',
    emoji: '🌱',
    color: '#4E7A50',
    features: [
      { key: 'pricing.feat.upgrades', vars: { count: FREE_LIMIT } },
      { key: 'pricing.feat.saveAll' },
      { key: 'pricing.feat.photos' },
      { key: 'pricing.feat.servings' },
      { key: 'pricing.feat.shopping' },
    ],
    stripeKey: null,
  },
  {
    id: 'wellness',
    nameKey: 'pricing.plan.plus',
    price: '$7.99',
    periodKey: 'pricing.period.month',
    emoji: '💚',
    color: '#15803D',
    features: [
      { key: 'pricing.feat.upgrades', vars: { count: MEMBER_LIMIT } },
      { key: 'pricing.feat.saveAll' },
      { key: 'pricing.feat.photos' },
      { key: 'pricing.feat.servings' },
      { key: 'pricing.feat.shopping' },
      { key: 'pricing.feat.pdf' },
      { key: 'pricing.feat.diets' },
    ],
    stripeKey: 'wellness',
  },
  {
    id: 'family',
    nameKey: 'pricing.plan.premium',
    price: '$24.99',
    periodKey: 'pricing.period.month',
    emoji: '⚡',
    color: '#166534',
    legacy: true,
    features: [
      { key: 'pricing.feat.upgrades', vars: { count: PLAN_LIMITS.family } },
      { key: 'pricing.feat.saveAll' },
      { key: 'pricing.feat.photos' },
      { key: 'pricing.feat.servings' },
      { key: 'pricing.feat.shopping' },
      { key: 'pricing.feat.pdf' },
    ],
    stripeKey: 'family',
  },
]

// Plans to show: Free + Membership; Premium only as the customer's own current plan.
export function visiblePlans(plan) {
  return PLANS.filter(p => !p.legacy || p.id === plan)
}

// FAQ entries hold catalog keys (q/a); {limit} is filled in at render time.
const FAQ_WEB = [
  { q: 'pricing.faq.cancel.q', a: 'pricing.faq.cancel.web.a' },
  { q: 'pricing.faq.trial.web.q', a: 'pricing.faq.trial.web.a' },
  { q: 'pricing.faq.payment.q', a: 'pricing.faq.payment.a' },
  { q: 'pricing.faq.diff.q', a: 'pricing.faq.diff.web.a' },
  { q: 'pricing.faq.switch.q', a: 'pricing.faq.switch.web.a' },
  { q: 'pricing.faq.privacy.q', a: 'pricing.faq.privacy.a' },
]

const FAQ_IOS = [
  { q: 'pricing.faq.billing.q', a: 'pricing.faq.billing.apple.a' },
  { q: 'pricing.faq.cancel.q', a: 'pricing.faq.cancel.apple.a' },
  { q: 'pricing.faq.trial.store.q', a: 'pricing.faq.trial.store.a' },
  { q: 'pricing.faq.diff.q', a: 'pricing.faq.diff.store.a' },
  { q: 'pricing.faq.switch.q', a: 'pricing.faq.switch.apple.a' },
  { q: 'pricing.faq.already.q', a: 'pricing.faq.already.a' },
  { q: 'pricing.faq.privacy.q', a: 'pricing.faq.privacy.a' },
]

const FAQ_GOOGLE = [
  { q: 'pricing.faq.billing.q', a: 'pricing.faq.billing.google.a' },
  { q: 'pricing.faq.cancel.q', a: 'pricing.faq.cancel.google.a' },
  { q: 'pricing.faq.trial.store.q', a: 'pricing.faq.trial.store.a' },
  { q: 'pricing.faq.diff.q', a: 'pricing.faq.diff.store.a' },
  { q: 'pricing.faq.switch.q', a: 'pricing.faq.switch.google.a' },
  { q: 'pricing.faq.already.q', a: 'pricing.faq.already.a' },
  { q: 'pricing.faq.privacy.q', a: 'pricing.faq.privacy.a' },
]

// Wording that differs between the two in-app stores (catalog keys; the store
// names themselves are brand names and stay untranslated).
const STORE_COPY = {
  apple: {
    name: 'App Store',
    noneFound: 'pricing.store.apple.noneFound',
    manageHint: 'pricing.store.apple.manageHint',
    disclosure: 'pricing.store.apple.disclosure',
    elsewhere: 'pricing.elsewhere.apple',
    faq: FAQ_IOS,
  },
  google: {
    name: 'Google Play',
    noneFound: 'pricing.store.google.noneFound',
    manageHint: 'pricing.store.google.manageHint',
    disclosure: 'pricing.store.google.disclosure',
    elsewhere: 'pricing.elsewhere.google',
    faq: FAQ_GOOGLE,
  },
}

function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{
      borderBottom: '1px solid var(--gray-200)',
      overflow: 'hidden',
    }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', background: 'none', border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 0', cursor: 'pointer', textAlign: 'left', gap: 12,
          fontFamily: 'var(--font)',
        }}
      >
        <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.4 }}>{q}</span>
        <span style={{
          fontSize: 18, color: 'var(--green)', flexShrink: 0,
          transform: open ? 'rotate(45deg)' : 'rotate(0)',
          transition: 'transform 0.2s ease',
          display: 'inline-block',
        }}>+</span>
      </button>
      {open && (
        <p style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.65, paddingBottom: 16, marginTop: -4 }}>
          {a}
        </p>
      )}
    </div>
  )
}

// Props for the in-app stores (Apple In-App Purchase on iOS, App Store 3.1.1;
// Google Play Billing in the Android app):
//   appleIAP          — true on the native iOS app (kept for compatibility)
//   storeIAP          — 'apple' | 'google' | null: which store sells plans here
//   appleProducts     — [{ plan, priceString, ... }] from the store (localized prices)
//   appleProductsError— message if the store could not load products
//   onApplePurchase(plan) → Promise<{ pending?, deferred?, message?, plan? }>
//   onRestorePurchases()  → Promise<{ plan, restored }>
//   onManageSubscription()
//   planSource        — 'apple' | 'google' | 'stripe' | 'manual' | null (who granted the current plan)
export default function PricingScreen({ plan, swapUsage, onBack, user, appleIAP = false, storeIAP = null, appleProducts, appleProductsError, onApplePurchase, onRestorePurchases, onManageSubscription, planSource }) {
  const { t, lang } = useI18n()
  const [loading, setLoading] = useState(null)
  const [error, setError]     = useState('')
  const [notice, setNotice]   = useState('')

  const store = storeIAP || (appleIAP ? 'apple' : null)
  const inApp = !!store
  const copy = inApp ? STORE_COPY[store] : null

  const swapsLeft = Math.max(0, FREE_LIMIT - (swapUsage?.count || 0))

  useEffect(() => { setError(''); setNotice('') }, [plan])

  const storePriceFor = (planKey) => appleProducts?.find(p => p.plan === planKey)?.priceString || null

  async function handleSubscribe(planKey) {
    setLoading(planKey)
    setError('')
    setNotice('')
    if (inApp) {
      try {
        const outcome = await onApplePurchase(planKey)
        if (outcome?.pending || outcome?.deferred) setNotice(outcome.message)
        else setNotice(t('pricing.thanks', { plan: outcome?.plan ? planDisplayName(outcome.plan, t) : t(PLAN_NAME_KEY[planKey]) }))
      } catch (e) {
        if (e?.name !== 'PurchaseCancelled') setError(e?.message || t('pricing.err.purchase'))
      } finally {
        setLoading(null)
      }
      return
    }
    try {
      // The server takes the account from the sign-in token, not from the request body.
      const res = await apiFetch(apiUrl('/api/create-checkout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: planKey, language: lang }),
      })
      const data = await res.json()
      if (data.url) { window.location.href = data.url; return }
      setError(data.error || t('pricing.err.generic'))
    } catch {
      setError(t('pricing.err.connect'))
    }
    setLoading(null)
  }

  async function handleRestore() {
    setLoading('restore')
    setError('')
    setNotice('')
    try {
      const result = await onRestorePurchases()
      if (result?.restored && result.plan !== 'free') {
        setNotice(t('pricing.restored', { plan: planDisplayName(result.plan, t) }))
      } else if (result?.plan && result.plan !== 'free') {
        const via = planSource === 'stripe' ? ' ' + t('pricing.via.stripe')
          : planSource === 'manual' ? ' ' + t('pricing.via.manual')
          : planSource === 'apple' ? ' ' + t('pricing.via.apple')
          : planSource === 'google' ? ' ' + t('pricing.via.google')
          : ''
        setNotice(t('pricing.noneFoundActive', { none: t(copy.noneFound), plan: planDisplayName(result.plan, t), via }))
      } else {
        setNotice(t('pricing.noneFoundSignIn', { none: t(copy.noneFound) }))
      }
    } catch (e) {
      setError(e?.message || t('pricing.err.restore'))
    } finally {
      setLoading(null)
    }
  }

  const FAQ = inApp ? copy.faq : FAQ_WEB
  // A paid plan granted elsewhere (Stripe on old2new.app, a complimentary
  // membership, or the other store) must not be sold again on top: the customer
  // would pay twice for the same thing (App Store 3.1.2(b); same principle on
  // Google Play). The cards become informational; Restore stays.
  const managedElsewhere = inApp && plan !== 'free' && !!planSource && planSource !== store
  const elsewhereMessage = planSource === 'manual' ? t('pricing.elsewhere.manual')
    : planSource === 'stripe' ? t('pricing.elsewhere.stripe')
    : STORE_COPY[planSource] ? t(STORE_COPY[planSource].elsewhere) : ''
  const currentPlanNote = planSource === 'manual' ? t('pricing.note.manual')
    : planSource === 'stripe' ? t('pricing.note.stripe')
    : planSource === 'apple' ? t('pricing.note.apple')
    : planSource === 'google' ? t('pricing.note.google')
    : ''

  return (
    <div className="animate-in">
      <div className="screen-header">
        <button className="back-btn" onClick={onBack} aria-label={t('pricing.back')}>←</button>
        <h1>{t('pricing.title')}</h1>
      </div>

      {/* Header */}
      <div style={{ padding: '24px 16px 8px', textAlign: 'center' }}>
        <div style={{ fontSize: 40, marginBottom: 10 }}>🌿</div>
        <h2 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -0.8, marginBottom: 8 }}>
          {t('pricing.headline')}
        </h2>
        <p style={{ fontSize: 17, color: 'var(--text-muted)', lineHeight: 1.5 }}>
          {t('pricing.subhead')}
        </p>

        {plan === 'free' && (
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8,
            background: swapsLeft === 0 ? 'var(--red-bg)' : 'var(--green-pale)',
            color: swapsLeft === 0 ? 'var(--red)' : 'var(--green-dark)',
            border: `1px solid ${swapsLeft === 0 ? '#FFCDD2' : 'var(--green-light)'}`,
            borderRadius: 20, padding: '6px 14px',
            fontSize: 15, fontWeight: 600, marginTop: 12,
          }}>
            {swapsLeft === 0 ? '⚠️' : '✨'}
            {swapsLeft === 0
              ? t('pricing.usedAll', { limit: FREE_LIMIT })
              : t('pricing.remaining', { left: swapsLeft, limit: FREE_LIMIT })}
          </div>
        )}
      </div>

      {error && (
        <div className="error-msg" style={{ margin: '0 16px 8px' }}>
          <span className="error-icon">⚠️</span>
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" style={{ margin: '0 16px 8px', fontSize: 15, color: 'var(--green-dark)', background: 'var(--green-pale)', border: '1px solid var(--green-light)', borderRadius: 10, padding: '10px 12px', lineHeight: 1.5 }}>
          {notice}
        </div>
      )}
      {inApp && appleProductsError && (
        <div className="error-msg" style={{ margin: '0 16px 8px' }}>
          <span className="error-icon">⚠️</span>
          <span>{appleProductsError}</span>
        </div>
      )}

      {/* Plan cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '16px 16px 8px' }}>
        {visiblePlans(plan).map((p) => {
          const isCurrent = plan === p.id
          const pName = t(p.nameKey)
          const isLoading = loading === p.stripeKey
          const price = inApp && p.stripeKey ? (storePriceFor(p.stripeKey) || p.price) : p.price
          const isPaidCurrentElsewhere = isCurrent && !!planSource && planSource !== store && inApp
          const productsReady = !inApp || !!storePriceFor(p.stripeKey)

          return (
            <div key={p.id} style={{
              background: 'white',
              border: `2px solid ${isCurrent ? p.color : 'var(--gray-200)'}`,
              borderRadius: 20, overflow: 'hidden',
              boxShadow: isCurrent ? `0 4px 20px ${p.color}22` : 'var(--shadow-xs)',
              position: 'relative',
            }}>
              {p.popular && (
                <div style={{ background: p.color, color: 'white', textAlign: 'center', fontSize: 14, fontWeight: 700, padding: '5px 0', letterSpacing: 0.5 }}>
                  {t('pricing.mostPopular')}
                </div>
              )}
              <div style={{ padding: '20px 20px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 28 }}>{p.emoji}</span>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>{pName}</div>
                      {isCurrent && (
                        <div style={{ fontSize: 13, fontWeight: 700, color: p.color, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                          {t('pricing.currentPlan')}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ fontSize: 26, fontWeight: 800, color: p.color }}>{price}</span>
                    <span style={{ fontSize: 15, color: 'var(--text-muted)' }}>{t(p.periodKey)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
                  {p.features.map((f) => (
                    <div key={f.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 16, lineHeight: 1.45, color: 'var(--text-secondary)' }}>
                      <span aria-hidden="true" style={{ color: p.color, fontWeight: 700, fontSize: 17, flexShrink: 0 }}>✓</span>
                      <span>
                        {t(f.key, f.vars)}
                        {f.key === 'pricing.feat.upgrades' && (
                          <span style={{ display: 'block', fontSize: 16, color: 'var(--text-muted)', marginTop: 2 }}>{t('pricing.feat.upgradesHint')}</span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>

                {p.legacy ? (
                  <p style={{ fontSize: 16, color: 'var(--text-muted)', textAlign: 'center', padding: '10px 0', lineHeight: 1.5 }}>
                    {t('pricing.legacyPremium')}
                    {isPaidCurrentElsewhere && currentPlanNote ? ` ${currentPlanNote}.` : ''}
                  </p>
                ) : p.stripeKey && managedElsewhere && !isCurrent ? (
                  <p style={{ fontSize: 14, color: 'var(--text-muted)', textAlign: 'center', padding: '10px 0', lineHeight: 1.5 }}>
                    {elsewhereMessage}
                  </p>
                ) : p.stripeKey ? (
                  <>
                    <button
                      className="btn btn-primary"
                      style={{ background: isCurrent ? 'var(--gray-200)' : p.color, boxShadow: 'none' }}
                      onClick={() => !isCurrent && handleSubscribe(p.stripeKey)}
                      disabled={isCurrent || !!loading || !productsReady}
                    >
                      {isLoading
                        ? <><div className="spinner" /> {inApp ? t('pricing.opening', { store: copy.name }) : t('pricing.redirectingStripe')}</>
                        : isCurrent
                          ? t('pricing.active')
                          : inApp
                            ? (plan !== 'free' ? t('pricing.switchTo', { name: pName }) : t('pricing.subscribeTo', { name: pName }))
                            : t('pricing.startPlan', { name: pName })}
                    </button>
                    {inApp && !isCurrent && (
                      <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', marginTop: 8, lineHeight: 1.5 }}>
                        {t('pricing.storeTerms', { name: pName, price, store: copy.name })}
                      </p>
                    )}
                    {isPaidCurrentElsewhere && (
                      <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', marginTop: 8, lineHeight: 1.5 }}>
                        {currentPlanNote}
                      </p>
                    )}
                  </>
                ) : (
                  <div style={{ textAlign: 'center', fontSize: 16, color: isCurrent ? p.color : 'var(--text-muted)', fontWeight: isCurrent ? 700 : 400, padding: '10px 0' }}>
                    {isCurrent ? t('pricing.yourCurrentPlan') : t('pricing.noCard')}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {inApp ? (
        <div style={{ padding: '8px 16px 4px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button className="btn btn-outline" style={{ width: '100%' }} onClick={handleRestore} disabled={!!loading}>
              {loading === 'restore' ? <><div className="spinner spinner-green" style={{ borderTopColor: 'var(--green)' }} /> {t('pricing.restoring')}</> : t('pricing.restore')}
            </button>
            {planSource === store && plan !== 'free' && onManageSubscription && (
              <button className="btn btn-ghost" style={{ width: '100%' }} onClick={onManageSubscription} disabled={!!loading}>
                {t('pricing.manage')}
              </button>
            )}
          </div>
          <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55, marginTop: 12 }}>
            {t(copy.disclosure)} {t(copy.manageHint)}
            {' '}
            <a href="https://old2new.app/terms.html" onClick={(e) => { e.preventDefault(); openExternal('https://old2new.app/terms.html') }} style={{ color: 'var(--green-dark)', fontWeight: 700 }}>{t('pricing.terms')}</a>
            {' · '}
            <a href="https://old2new.app/privacy.html" onClick={(e) => { e.preventDefault(); openExternal('https://old2new.app/privacy.html') }} style={{ color: 'var(--green-dark)', fontWeight: 700 }}>{t('pricing.privacy')}</a>
          </p>
        </div>
      ) : (
        <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--text-muted)', padding: '8px 16px 4px' }}>
          {t('pricing.webFooter')}
        </p>
      )}

      {/* FAQ */}
      <div style={{ padding: '32px 16px 16px' }}>
        <h3 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -0.4, marginBottom: 4 }}>
          {t('pricing.faqTitle')}
        </h3>
        <p style={{ fontSize: 15, color: 'var(--text-muted)', marginBottom: 20 }}>
          {t('pricing.faqSub')}
        </p>
        <div>
          {FAQ.map((item) => <FaqItem key={item.q + item.a} q={t(item.q)} a={t(item.a, { limit: FREE_LIMIT, member: MEMBER_LIMIT })} />)}
        </div>

        <div style={{
          marginTop: 28, padding: '20px', background: 'var(--green-pale)',
          borderRadius: 16, border: '1px solid var(--green-light)', textAlign: 'center',
        }}>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)', marginBottom: 8 }}>
            {t('pricing.stillQuestions')}
          </p>
          <a
            href="mailto:admin@old2new.app"
            onClick={(e) => { e.preventDefault(); window.open('mailto:admin@old2new.app'); }}
            style={{ fontSize: 16, fontWeight: 700, color: 'var(--green-dark)', textDecoration: 'none', cursor: 'pointer' }}
          >
            ✉️ admin@old2new.app
          </a>
        </div>
      </div>

      <div className="footer-disclaimer" style={{ marginTop: 8 }}>
        <p>{t('legal.shortDisclaimer')}</p>
      </div>
    </div>
  )
}
