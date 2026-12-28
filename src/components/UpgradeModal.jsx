import { useState } from 'react'
import { apiUrl } from '../apiBase'
import { supabase } from '../supabase'
import { IAP_PRODUCTS } from '../iap/products.js'
import { PLAN_LIMITS } from '../planLimits.js'
import { useI18n } from '../i18n/index.jsx'

// Shown when the monthly transformation quota is used up.
//   • Web: Stripe Checkout (unchanged).
//   • iOS native: Apple In-App Purchase via `onApplePurchase(plan)` (App Store 3.1.1).
//   • Android app (billing-enabled build): Google Play Billing via the same
//     `onApplePurchase(plan)` callback (App.jsx routes it to the right store).
//   • Android build without billing: no purchases — informational only.
const STORE_COPY = {
  apple:  { name: 'App Store',   disclosure: 'pricing.upgrade.apple.disclosure' },
  google: { name: 'Google Play', disclosure: 'pricing.upgrade.google.disclosure' },
}

export default function UpgradeModal({ onClose, onViewPlans, swapUsage, plan = 'free', isTWA, appleIAP, storeIAP, onApplePurchase, onRestorePurchases, appleProducts }) {
  const { t, lang } = useI18n()
  const [loading, setLoading] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const store = storeIAP || (appleIAP ? 'apple' : null)
  const inApp = !!store
  const priceFor = (plan) => appleProducts?.find(p => p.plan === plan)?.priceString || IAP_PRODUCTS[plan].fallbackPrice

  async function handleSubscribe(plan) {
    setLoading(plan)
    setError('')
    setNotice('')
    if (inApp) {
      try {
        const outcome = await onApplePurchase(plan)
        if (outcome?.pending || outcome?.deferred) { setNotice(outcome.message); setLoading(null); return }
        onClose()
      } catch (e) {
        if (e?.name !== 'PurchaseCancelled') setError(e?.message || t('pricing.upgrade.err.purchase'))
        setLoading(null)
      }
      return
    }
    try {
      // The server derives the account id for the checkout from this session
      // token (client_reference_id); the Stripe webhook and /api/verify-session
      // only write the paid plan to the profile when it is present. Without
      // it the purchase would succeed in Stripe but never become Plus/Premium.
      let token = ''
      try {
        const { data } = await supabase.auth.getSession()
        token = data?.session?.access_token || ''
      } catch {}
      if (!token) {
        setError(t('pricing.upgrade.err.signIn'))
        setLoading(null)
        return
      }
      const res = await fetch(apiUrl('/api/create-checkout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan, language: lang }),
      })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      } else {
        setError(data.error || t('pricing.upgrade.err.generic'))
        setLoading(null)
      }
    } catch {
      setError(t('pricing.upgrade.err.connect'))
      setLoading(null)
    }
  }

  // Members who reach their monthly allowance are not sold anything: there is
  // one paid plan and no credit packs (2027 pricing). They see when it resets.
  const isMember = !!plan && plan !== 'free'
  const noPurchases = (isTWA && !inApp) || isMember
  const limit = swapUsage?.limit ?? PLAN_LIMITS[plan] ?? PLAN_LIMITS.free
  const vars = { limit, member: PLAN_LIMITS.wellness }
  const opening = inApp ? t('pricing.opening', { store: STORE_COPY[store].name }) : t('pricing.upgrade.redirecting')

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="modal-handle" />

        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{
            width: 64, height: 64, borderRadius: 18,
            background: '#FFF3E0', margin: '0 auto 14px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 32,
          }}>
            🌿
          </div>
          <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8, letterSpacing: -0.5 }}>
            {t('pricing.upgrade.title', vars)}
          </h2>
          <p style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {isMember
              ? t('pricing.upgrade.memberBody', vars)
              : noPurchases
                ? t('pricing.upgrade.bodyNoPurchase', vars)
                : t('pricing.upgrade.body', vars)}
          </p>
        </div>

        {error && (
          <div className="error-msg mb-12">
            <span className="error-icon">⚠️</span>
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" style={{ fontSize: 15, color: 'var(--green-dark)', background: 'var(--green-pale)', border: '1px solid var(--green-light)', borderRadius: 10, padding: '10px 12px', marginBottom: 12, lineHeight: 1.5 }}>
            {notice}
          </div>
        )}

        {noPurchases ? (
          <button
            className="btn btn-primary"
            onClick={onClose}
            style={{ width: '100%' }}
          >
            {t('pricing.upgrade.ok')}
          </button>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
              <button
                className="btn btn-primary"
                onClick={() => handleSubscribe('wellness')}
                disabled={!!loading}
                style={{ position: 'relative', whiteSpace: 'normal', lineHeight: 1.3, padding: '12px 16px', height: 'auto' }}
              >
                {loading === 'wellness' ? (
                  <><div className="spinner" /> {opening}</>
                ) : (
                  <>{t('pricing.upgrade.plus', { price: priceFor('wellness'), count: PLAN_LIMITS.wellness })}</>
                )}
              </button>

              <button
                className="btn btn-ghost"
                onClick={onViewPlans}
                disabled={!!loading}
                style={{ width: '100%' }}
              >
                {t('pricing.upgrade.seePlans')}
              </button>
              {inApp && onRestorePurchases && (
                <button
                  className="btn btn-ghost"
                  onClick={onRestorePurchases}
                  disabled={!!loading}
                  style={{ width: '100%', fontSize: 15 }}
                >
                  {t('pricing.restore')}
                </button>
              )}
            </div>

            {inApp && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.5, marginBottom: 10 }}>
                {t(STORE_COPY[store].disclosure)}
              </p>
            )}

            <button
              className="btn btn-ghost"
              onClick={onClose}
              style={{ width: '100%', color: 'var(--text-muted)', fontSize: 15 }}
              disabled={!!loading}
            >
              {t('pricing.upgrade.notNow')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
