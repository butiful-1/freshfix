import { useEffect, useState } from 'react'
import { apiUrl } from '../apiBase'
import { apiFetch } from '../apiAuth.js'
import { useI18n } from '../i18n/index.jsx'
import { PLAN_LIMITS } from '../planLimits.js'

const PLAN_LABELS = {
  wellness: { nameKey: 'pricing.plan.plus',    emoji: '💚', taglineKey: 'pricing.success.plus.tagline' },
  family:   { nameKey: 'pricing.plan.premium', emoji: '⚡', taglineKey: 'pricing.success.premium.tagline' },
}

export default function PaymentSuccessScreen({ sessionId, onPlanUpdate, onContinue }) {
  const { t } = useI18n()
  const [status, setStatus] = useState('verifying') // verifying | success | error
  const [planInfo, setPlanInfo] = useState(null)

  useEffect(() => {
    if (!sessionId) {
      setStatus('error')
      return
    }
    // The server only confirms a checkout for the account that is signed in. Right
    // after returning from Stripe the session may still be loading, so wait for it
    // briefly. Stripe also notifies our server directly, so the plan activates even
    // if this page cannot confirm it.
    let cancelled = false
    const verify = async (attempt = 0) => {
      try {
        const r = await apiFetch(apiUrl(`/api/verify-session?sessionId=${encodeURIComponent(sessionId)}`))
        const data = await r.json().catch(() => ({}))
        if (cancelled) return
        if (r.ok && data.plan && data.status === 'paid') {
          setPlanInfo(PLAN_LABELS[data.plan] || PLAN_LABELS.wellness)
          onPlanUpdate(data.plan)
          setStatus('success')
        } else if ((r.status === 401 || r.status === 503) && attempt < 4) {
          setTimeout(() => { if (!cancelled) verify(attempt + 1) }, 1500)
        } else {
          setStatus('error')
        }
      } catch {
        if (!cancelled) setStatus('error')
      }
    }
    verify()
    return () => { cancelled = true }
  }, [sessionId])

  return (
    <div className="animate-in" style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: '40px 24px', textAlign: 'center',
      background: 'linear-gradient(160deg, var(--green-pale) 0%, var(--green-bg) 40%, white 100%)',
    }}>

      {status === 'verifying' && (
        <>
          <div style={{ fontSize: 64, marginBottom: 24 }}>🌿</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
            {t('pricing.success.verifying')}
          </h1>
          <div className="loading-dots" style={{ marginTop: 16 }}>
            <span /><span /><span />
          </div>
        </>
      )}

      {status === 'success' && planInfo && (
        <>
          <div style={{
            width: 100, height: 100, borderRadius: 28,
            background: 'var(--green)', display: 'flex',
            alignItems: 'center', justifyContent: 'center',
            fontSize: 52, marginBottom: 28,
            boxShadow: '0 16px 48px rgba(34,197,94,0.4)',
          }}>
            {planInfo.emoji}
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -1, marginBottom: 10 }}>
            {t('pricing.success.welcome', { name: t(planInfo.nameKey) })}
          </h1>
          <p style={{ fontSize: 17, color: 'var(--green-dark)', fontWeight: 600, marginBottom: 8 }}>
            {t(planInfo.taglineKey, { count: PLAN_LIMITS.wellness })}
          </p>
          <p style={{ fontSize: 17, color: 'var(--text-muted)', lineHeight: 1.6, maxWidth: 300, marginBottom: 36 }}>
            {t('pricing.success.active')}
          </p>
          <button className="btn btn-primary" style={{ maxWidth: 320, width: '100%' }} onClick={onContinue}>
            {t('pricing.success.start')}
          </button>
        </>
      )}

      {status === 'error' && (
        <>
          <div style={{ fontSize: 64, marginBottom: 20 }}>✅</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 10 }}>
            {t('pricing.success.received')}
          </h1>
          <p style={{ fontSize: 17, color: 'var(--text-muted)', lineHeight: 1.6, maxWidth: 300, marginBottom: 28 }}>
            {t('pricing.success.activating')}
          </p>
          <button className="btn btn-primary" style={{ maxWidth: 320, width: '100%' }} onClick={onContinue}>
            {t('pricing.success.continue')}
          </button>
        </>
      )}
    </div>
  )
}
