import { useState } from 'react'
import { useI18n } from '../i18n/index.jsx'
import { supabase } from '../supabase'
import { localizeAuthError } from '../authState.js'
import PasswordInput from './auth/PasswordInput'

export default function ResetPasswordScreen({ onSuccess }) {
  const { t, lang } = useI18n()
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (password.length < 8)  { setError(t('auth.error.passwordTooShort')); return }
    if (password !== confirm)  { setError(t('auth.error.passwordsMismatch')); return }
    setLoading(true)
    setError('')
    const { data: sessionData } = await supabase.auth.getSession()
    console.log('[Old2New] ResetPassword getSession:', JSON.stringify(sessionData?.session ? { user: sessionData.session.user?.email, expires_at: sessionData.session.expires_at } : null))
    if (!sessionData?.session) {
      setLoading(false)
      setError(t('auth.error.resetSessionExpired'))
      return
    }
    const { error: err } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (err) { setError(localizeAuthError(err.message, lang, t)); return }
    onSuccess()
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(160deg, var(--green-pale) 0%, var(--green-bg) 35%, white 100%)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      padding: '40px 20px',
    }}>
      <div style={{ textAlign: 'center', marginBottom: 28 }}>
        <div style={{
          width: 72, height: 72, borderRadius: 20, background: 'var(--green)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 38, margin: '0 auto 14px',
          boxShadow: '0 12px 36px rgba(34,197,94,0.35)',
        }}>
          🔑
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-primary)', letterSpacing: -0.8 }}>
          {t('auth.reset.title')}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 6 }}>
          {t('auth.reset.subtitle')}
        </p>
      </div>

      <div style={{ width: '100%', maxWidth: 400 }}>
        {error && (
          <div className="error-msg" style={{ marginBottom: 16 }}>
            <span className="error-icon">⚠️</span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {t('auth.reset.newPassword')}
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

          <div>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {t('auth.reset.confirmPassword')}
            </label>
            <PasswordInput
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              placeholder={t('auth.reset.confirmPlaceholder')}
              autoComplete="new-password"
              required
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
            style={{ marginTop: 4, minHeight: 52, fontSize: 16 }}
          >
            {loading ? t('auth.reset.updating') : t('auth.reset.update')}
          </button>
        </form>
      </div>

      <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 28, maxWidth: 300, lineHeight: 1.6 }}>
        {t('auth.disclaimer.notMedical')}
      </p>
    </div>
  )
}
