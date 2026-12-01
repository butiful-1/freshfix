// Startup screen for a returning user, shown while the saved session is being
// checked (src/sessionCheck.js). It replaces the public landing / sign-in page
// that used to flash here: the sign-in page is only shown once the check has
// confirmed the user is signed out.
//
//   failed = false → brief "Opening your account…" message
//   failed = true  → the check could not reach the server: explain, offer Retry
//
// The same look (leaf + message) is painted by the inline boot script in
// index.html before this bundle has loaded, so the two blend into one screen.
import { useI18n } from '../i18n/index.jsx'

export default function SessionCheckScreen({ failed = false, onRetry, onSignIn }) {
  const { t } = useI18n()
  return (
    <div
      className="app"
      data-testid={failed ? 'session-error' : 'session-check'}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}
    >
      <div style={{ textAlign: 'center', padding: '0 32px', maxWidth: 360 }}>
        <div style={{ fontSize: 56, marginBottom: 20, filter: 'drop-shadow(0 6px 16px rgba(34,197,94,0.4))' }}>🌿</div>
        {failed ? (
          <div role="alert">
            <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8, lineHeight: 1.35 }}>
              {t('common.sessionCheckFailedTitle')}
            </p>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 20, lineHeight: 1.5 }}>
              {t('common.sessionCheckFailed')}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              data-testid="session-retry"
              style={{ fontSize: 15, padding: '12px 32px', width: 'auto' }}
              onClick={onRetry}
            >
              {t('common.retry')}
            </button>
            <div style={{ marginTop: 18 }}>
              <button
                type="button"
                data-testid="session-go-sign-in"
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, textDecoration: 'underline', cursor: 'pointer', padding: 8 }}
                onClick={onSignIn}
              >
                {t('common.sessionGoToSignIn')}
              </button>
            </div>
          </div>
        ) : (
          <div role="status" aria-live="polite">
            <div className="loading-dots"><span /><span /><span /></div>
            <p style={{ fontSize: 15, color: 'var(--text-muted)', marginTop: 18, lineHeight: 1.5 }}>
              {t('common.checkingSession')}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
