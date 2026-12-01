import { useState } from 'react'
import { useI18n } from '../i18n/index.jsx'
import { supabase } from '../supabase'
import PasswordInput from './auth/PasswordInput'
import { localizeAuthError } from '../authState.js'
import { authCallbackUrl, startGoogleSignIn, isNativeApp } from '../authRedirect'
import { MARKETING_CONSENT_VERSION } from '../marketingConsent'

export default function SignUpScreen({ onLogin, onHome }) {
  const { t, lang } = useI18n()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [marketingConsent, setMarketingConsent] = useState(false)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState('')
  const [done, setDone]         = useState(false)
  const [resent, setResent]     = useState(false)

  const [googleLoading, setGoogleLoading] = useState(false)

  function handleGoogleSignIn() {
    setGoogleLoading(true)
    startGoogleSignIn().catch(err => {
      console.error('[Old2New] Google OAuth error:', err)
      setGoogleLoading(false)
    })
  }

  async function handleSignUp(e) {
    e.preventDefault()
    if (!email.trim() || !password.trim()) { setError(t('auth.error.emailPasswordRequired')); return }
    if (password.length < 8) { setError(t('auth.error.passwordTooShort')); return }

    setLoading(true); setError('')
    const { data, error: err } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: authCallbackUrl(),
        // Persisted on auth.users regardless of email-confirmation status,
        // so it survives the gap until a session exists. Synced into
        // profiles on first login — see loadProfile in App.jsx.
        data: {
          marketing_email_consent: marketingConsent,
          marketing_email_consent_source: 'signup',
          marketing_email_consent_version: MARKETING_CONSENT_VERSION,
          marketing_email_consented_at: marketingConsent ? new Date().toISOString() : null,
        },
      },
    })
    setLoading(false)

    if (err) { setError(localizeAuthError(err.message, lang, t)); return }
    // With email confirmation on, Supabase answers a signup for an existing
    // address with a placeholder user (identities: []) and sends NO email,
    // to prevent account enumeration. Showing "check your email" there
    // strands the user — tell them to sign in / reset instead.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      setError(t('auth.error.accountExists'))
      return
    }
    if (!data.session) {
      setDone(true)
    }
    // If session exists (email confirm disabled), onAuthStateChange handles redirect
  }

  if (done) {
    return (
      <div className="splash" style={{ background: 'linear-gradient(160deg, var(--green-pale), var(--green-bg) 40%, white 100%)' }}>
        <div style={{ textAlign: 'center', padding: '0 24px', maxWidth: 320 }}>
          <div style={{ fontSize: 64, marginBottom: 20 }}>📬</div>
          <h2 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
            {t('auth.signup.checkEmail.title')}
          </h2>
          <p style={{ fontSize: 15, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 8 }}>
            {t('auth.signup.checkEmail.sent')} <strong>{email}</strong>.
          </p>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 28 }}>
            {t('auth.signup.checkEmail.instructions')}
          </p>
          <button className="btn btn-primary" onClick={onLogin} style={{ width: '100%', marginBottom: 10 }}>
            {t('auth.signup.goToSignIn')}
          </button>
          <button
            className="btn btn-ghost"
            style={{ width: '100%' }}
            onClick={async () => {
              setResent(false)
              await supabase.auth.resend({ type: 'signup', email: email.trim() })
              setResent(true)
            }}
          >
            {resent ? t('auth.signup.resent') : t('auth.signup.resend')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(160deg, var(--green-pale) 0%, var(--green-bg) 35%, white 100%)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '40px 20px',
    }}>
      {/* Logo */}
      <div style={{ textAlign: 'center', marginBottom: 28 }}>
        <button
          type="button"
          onClick={onHome}
          aria-label={t('auth.homeAria')}
          style={{
          width: 72, height: 72, borderRadius: 20, background: 'var(--green)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 38, margin: '0 auto 14px',
          boxShadow: '0 12px 36px rgba(34,197,94,0.35)',
          border: 'none', cursor: 'pointer', padding: 0,
        }}>
          🌿
        </button>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -0.8 }}>
          {t('auth.signup.title')}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 6 }}>
          {t('auth.signup.subtitle')}
        </p>
      </div>

      {/* Form */}
      <div style={{ width: '100%', maxWidth: 400 }}>
        {error && (
          <div className="error-msg" style={{ marginBottom: 16 }}>
            <span className="error-icon">⚠️</span>
            <span>{error}</span>
          </div>
        )}

        {/* Google is web-only for iOS v1 (App Store rule 4.8 would otherwise require Sign in with Apple). */}
        {!isNativeApp() && (<>
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleLoading}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, width: '100%', minHeight: 52, background: 'white', border: '1.5px solid #DADCE0', borderRadius: 28, fontSize: 15, fontWeight: 600, color: '#3C4043', cursor: googleLoading ? 'not-allowed' : 'pointer', opacity: googleLoading ? 0.5 : 1, marginBottom: 4 }}
        >
          <svg width="18" height="18" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style={{ flexShrink: 0 }}><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
          {googleLoading ? t('auth.google.connecting') : t('auth.google.continue')}
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '10px 0' }}>
          <div style={{ flex: 1, height: 1, background: 'var(--gray-300)' }} />
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>{t('auth.or')}</span>
          <div style={{ flex: 1, height: 1, background: 'var(--gray-300)' }} />
        </div>
        </>)}

        <form onSubmit={handleSignUp} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {t('auth.email.label')}
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder={t('auth.email.placeholder')}
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {t('auth.password.label')}
            </label>
            <PasswordInput
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={t('auth.signup.passwordPlaceholder')}
              autoComplete="new-password"
              required
              disabled={loading}
              showStrength
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={marketingConsent}
              onChange={e => setMarketingConsent(e.target.checked)}
              style={{ width: 18, height: 18, marginTop: 1, accentColor: 'var(--green)', cursor: 'pointer', flexShrink: 0 }}
            />
            <span style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              {t('auth.signup.marketingConsent')}
            </span>
          </label>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
            style={{ marginTop: 4, minHeight: 52, fontSize: 16 }}
          >
            {loading ? <><div className="spinner" /> {t('auth.signup.creating')}</> : t('auth.signup.create')}
          </button>
        </form>

        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <p style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            {t('auth.signup.haveAccount')}{' '}
            <button
              onClick={onLogin}
              style={{ background: 'none', border: 'none', color: 'var(--green-dark)', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}
            >
              {t('auth.signup.signIn')}
            </button>
          </p>
        </div>
      </div>

      <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 28, maxWidth: 300, lineHeight: 1.6 }}>
        {t('auth.signup.terms')}
      </p>
    </div>
  )
}
