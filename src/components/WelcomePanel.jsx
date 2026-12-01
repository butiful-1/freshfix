import LanguageSwitcher from '../i18n/LanguageSwitcher.jsx'
import { useI18n } from '../i18n/index.jsx'

// Sits directly under the Old2New logo bar on the landing page / app welcome
// screen: language choice first, then Create Account / Sign In (same screen).
// Everything here is >= 44px tall and visible on a phone without scrolling.
export default function WelcomePanel({ onSignUp, onLogin }) {
  const { t } = useI18n()
  const base = { flex: 1, minHeight: 48, borderRadius: 10, fontSize: 16, fontWeight: 700, cursor: 'pointer' }
  return (
    <section
      aria-label={t('welcome.panelLabel')}
      data-testid="welcome-panel"
      style={{ background: '#F8F3EB', borderBottom: '1px solid #EDE8E1', padding: '14px 16px 16px' }}
    >
      <div style={{ maxWidth: 520, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <LanguageSwitcher />
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" data-testid="welcome-create-account" onClick={onSignUp}
            style={{ ...base, background: '#22C55E', color: '#fff', border: 'none' }}>
            {t('welcome.createAccount')}
          </button>
          <button type="button" data-testid="welcome-sign-in" onClick={onLogin}
            style={{ ...base, background: '#fff', color: '#111827', border: '1.5px solid #C2BAB0' }}>
            {t('welcome.signIn')}
          </button>
        </div>
      </div>
    </section>
  )
}
