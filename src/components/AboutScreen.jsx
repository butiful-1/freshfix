import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../i18n/index.jsx'
import LanguageSwitcher from '../i18n/LanguageSwitcher.jsx'
import { supabase } from '../supabase'
import { apiUrl } from '../apiBase'
import { requestAccountDeletion } from '../deleteAccount'
import SourcesLink from './shared/SourcesLink.jsx'
import { HEALTH_GOALS, topicsForGoals } from '../data/healthGoals.js'
import { planDisplayName } from '../iap/products.js'

// Apple Guideline 5.1.1(v): account deletion must be initiated and completed
// in-app. This is an in-app confirmation modal (NOT window.confirm/alert, which
// are unreliable in the iOS WKWebView) that clearly states what is deleted,
// requires an explicit confirm, shows progress and any error inline, and never
// leaves the user unsure whether deletion happened.
function DeleteAccountModal({ email, onCancel, onConfirmed, hasAppleSubscription, hasGoogleSubscription }) {
  const { t } = useI18n()
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  async function confirmDelete() {
    setDeleting(true)
    setError('')
    try {
      const { data } = await supabase.auth.getSession()
      await requestAccountDeletion({
        token: data?.session?.access_token,
        endpoint: apiUrl('/api/delete-account'),
      })
      onConfirmed()
    } catch (e) {
      setError(t('account.del.error', { message: e.message }))
      setDeleting(false)
    }
  }

  // Portaled to <body>: a position:fixed overlay inside the animated screen
  // container is positioned relative to that container and lands off-screen
  // when the About page is scrolled (seen on iPad in build-7 QA).
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('account.del.aria')}
      style={{
        position: 'fixed', inset: 0, zIndex: 2000,
        background: 'rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
      onClick={() => { if (!deleting) onCancel() }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'white', borderRadius: 18, padding: '24px 22px',
          maxWidth: 380, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        }}
      >
        <div style={{ fontSize: 40, textAlign: 'center', marginBottom: 8 }}>⚠️</div>
        <h3 style={{ fontSize: 19, fontWeight: 800, color: 'var(--text-primary)', textAlign: 'center', margin: '0 0 12px' }}>
          {t('account.del.title')}
        </h3>
        <p style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.55, margin: '0 0 8px' }}>
          {t('account.del.introBefore')}<strong>{email}</strong>{t('account.del.introAfter')}
        </p>
        <ul style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 14px', paddingLeft: 20 }}>
          <li>{t('account.del.item1')}</li>
          <li>{t('account.del.item2')}</li>
          <li>{t('account.del.item3')}</li>
        </ul>
        {hasAppleSubscription && (
          <p style={{ fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.55, margin: '0 0 14px', background: 'var(--amber-pale, #FFFBEB)', border: '1px solid #FCD34D', borderRadius: 10, padding: '10px 12px' }}>
            <strong>{t('account.del.appleLabel')}</strong> {t('account.del.appleBody')}
          </p>
        )}
        {hasGoogleSubscription && (
          <p style={{ fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.55, margin: '0 0 14px', background: 'var(--amber-pale, #FFFBEB)', border: '1px solid #FCD34D', borderRadius: 10, padding: '10px 12px' }}>
            <strong>{t('account.del.googleLabel')}</strong> {t('account.del.googleBody')}
          </p>
        )}
        <p style={{ fontSize: 15, color: 'var(--red)', fontWeight: 600, lineHeight: 1.5, margin: '0 0 18px' }}>
          {t('account.del.cannotUndo')}
        </p>

        {error && (
          <p role="alert" style={{ fontSize: 15, color: 'var(--red)', background: 'var(--red-bg)', borderRadius: 10, padding: '10px 12px', margin: '0 0 14px', lineHeight: 1.5 }}>
            {error}
          </p>
        )}

        <button
          onClick={confirmDelete}
          disabled={deleting}
          style={{
            width: '100%', background: 'var(--red)', color: 'white', border: 'none',
            borderRadius: 12, padding: '13px', fontSize: 17, fontWeight: 700,
            cursor: deleting ? 'default' : 'pointer', opacity: deleting ? 0.7 : 1,
          }}
        >
          {deleting ? t('account.del.deleting') : t('account.del.confirm')}
        </button>
        <button
          onClick={onCancel}
          disabled={deleting}
          style={{
            width: '100%', marginTop: 10, background: 'none', color: 'var(--text-secondary)',
            border: '1px solid var(--gray-200)', borderRadius: 12, padding: '12px',
            fontSize: 17, fontWeight: 600, cursor: deleting ? 'default' : 'pointer',
          }}
        >
          {t('account.del.cancel')}
        </button>
      </div>
    </div>,
    document.body
  )
}

const PREF_OPTIONS = [
  { key: 'noPork',     label: 'account.pref.noPork',     icon: '🐷', desc: 'account.pref.noPork.desc' },
  { key: 'vegan',      label: 'account.pref.vegan',      icon: '🌱', desc: 'account.pref.vegan.desc' },
  { key: 'dairyFree',  label: 'account.pref.dairyFree',  icon: '🥛', desc: 'account.pref.dairyFree.desc' },
  { key: 'glutenFree', label: 'account.pref.glutenFree', icon: '🌾', desc: 'account.pref.glutenFree.desc' },
  { key: 'noNuts',     label: 'account.pref.noNuts',     icon: '🥜', desc: 'account.pref.noNuts.desc' },
]

function DietaryPreferencesSection({ dietaryPreferences, onSave }) {
  const { t } = useI18n()
  const [prefs, setPrefs] = useState({
    noPork: false, vegan: false, dairyFree: false, glutenFree: false, noNuts: false, custom: '',
    ...dietaryPreferences,
  })
  const [saved, setSaved] = useState(false)

  const toggle = (key) => {
    setPrefs(prev => ({ ...prev, [key]: !prev[key] }))
    setSaved(false)
  }

  const handleSave = () => {
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
    onSave(prefs)
  }

  return (
    <div className="about-section">
      <h3>{t('account.prefs.title')}</h3>
      <p style={{ fontSize: 15, color: 'var(--text-muted)', marginBottom: 14, lineHeight: 1.5 }}>
        {t('account.prefs.intro')}
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
        {PREF_OPTIONS.map(({ key, label, icon, desc }) => (
          <label
            key={key}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
              background: prefs[key] ? 'var(--green-pale)' : 'var(--gray-50)',
              border: `1px solid ${prefs[key] ? 'var(--green-light)' : 'var(--gray-200)'}`,
              borderRadius: 12, cursor: 'pointer', transition: 'all 0.15s',
            }}
          >
            <input
              type="checkbox"
              checked={!!prefs[key]}
              onChange={() => toggle(key)}
              style={{ width: 18, height: 18, accentColor: 'var(--green)', cursor: 'pointer', flexShrink: 0 }}
            />
            <span style={{ fontSize: 22, flexShrink: 0 }}>{icon}</span>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{t(label)}</div>
              <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{t(desc)}</div>
            </div>
          </label>
        ))}
      </div>

      <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
          {t('account.prefs.custom')}
        </label>
        <input
          type="text"
          value={prefs.custom || ''}
          onChange={e => { setPrefs(prev => ({ ...prev, custom: e.target.value })); setSaved(false) }}
          placeholder={t('account.prefs.customPlaceholder')}
          style={{
            width: '100%', padding: '10px 12px', fontSize: 16,
            border: '1px solid var(--gray-200)', borderRadius: 10,
            fontFamily: 'var(--font)', color: 'var(--text-primary)',
            outline: 'none', background: 'white',
          }}
        />
      </div>

      <button
        onClick={handleSave}
        className="btn btn-primary"
        style={{ width: '100%', fontSize: 16 }}
      >
        {saved ? t('account.prefs.saved') : t('account.prefs.save')}
      </button>
    </div>
  )
}

function MarketingConsentSection({ marketingEmailConsent, onSave }) {
  const { t } = useI18n()
  return (
    <div className="about-section">
      <h3>{t('account.email.title')}</h3>
      <label
        style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px',
          background: marketingEmailConsent ? 'var(--green-pale)' : 'var(--gray-50)',
          border: `1px solid ${marketingEmailConsent ? 'var(--green-light)' : 'var(--gray-200)'}`,
          borderRadius: 12, cursor: 'pointer', transition: 'all 0.15s',
        }}
      >
        <input
          type="checkbox"
          checked={!!marketingEmailConsent}
          onChange={e => onSave(e.target.checked)}
          style={{ width: 18, height: 18, accentColor: 'var(--green)', cursor: 'pointer', flexShrink: 0 }}
        />
        <span style={{ fontSize: 16, color: 'var(--text-primary)', lineHeight: 1.5 }}>
          {t('legal.marketingConsentLabel')}
        </span>
      </label>
      <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 8 }}>
        {t('account.email.off')}
      </p>
    </div>
  )
}

const STEPS = [
  { n: '1', icon: '📋', title: 'account.step1.title', desc: 'account.step1.desc' },
  { n: '2', icon: '🎯', title: 'account.step2.title', desc: 'account.step2.desc' },
  { n: '3', icon: '✨', title: 'account.step3.title', desc: 'account.step3.desc' },
]

const DIETS = [
  'account.diet.glp1', 'account.diet.keto', 'account.diet.med',
  'account.diet.protein', 'account.diet.sugar', 'account.diet.calorie', 'account.diet.diabetic',
]

export default function AboutScreen({ user, onLogout, signingOut = false, onAccountDeleted, dietaryPreferences, onSavePreferences, marketingEmailConsent, onSaveMarketingConsent, onViewReferences, subscription }) {
  const { t } = useI18n()
  // App Store rule 5.1.1(v): account deletion is initiated and completed in-app
  // via an in-app confirmation modal (see DeleteAccountModal).
  const [showDeleteModal, setShowDeleteModal] = useState(false)

  function handleAccountDeleted() {
    setShowDeleteModal(false)
    // Local session is now invalid server-side. onAccountDeleted clears it and
    // shows an explicit "Account deleted" confirmation (not the generic
    // sign-out toast) on the signed-out home screen.
    ;(onAccountDeleted || onLogout)()
  }

  return (
    <div className="animate-in">
      <div className="screen-header">
        <div className="header-logo">
          <div className="header-logo-icon">🌿</div>
          <span className="header-logo-text">Old<span style={{color:'var(--amber)'}}>2</span><span>New</span></span>
        </div>
      </div>

      {/* Hero */}
      <div className="about-hero">
        <div className="about-logo">🌿</div>
        <div className="about-name">Old<span style={{color:'var(--amber)'}}>2</span><span style={{color:'var(--green)'}}>New</span></div>
        <div className="about-version">{t('account.version')}</div>
      </div>

      <div className="about-content" style={{ paddingBottom: 0 }}>
        {/* Language / Idioma */}
        <div className="about-section" data-testid="settings-language">
          <h3>{t('language.settingsLabel')}</h3>
          <p style={{ fontSize: 15, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5 }}>
            {t('language.settingsHint')}
          </p>
          <LanguageSwitcher label={false} testId="language-switcher-settings" />
        </div>
      </div>

      <div className="about-content">

        {/* What is Old2New */}
        <div className="about-section">
          <h3>{t('account.about.title')}</h3>
          <p>
            {t('account.about.p1')}
          </p>
          <p style={{ marginTop: 10 }}>
            {t('account.about.p2')}
          </p>
        </div>

        {/* How it works */}
        <div className="about-section">
          <h3>{t('account.how.title')}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 4 }}>
            {STEPS.map((s) => (
              <div key={s.n} style={{
                display: 'flex', alignItems: 'flex-start', gap: 14,
                padding: '16px 18px',
                background: 'var(--green-pale)',
                borderRadius: 16,
                border: '1px solid var(--green-light)',
              }}>
                <div style={{
                  width: 36, height: 36, borderRadius: '50%',
                  background: 'var(--green)', color: 'white',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 17, fontWeight: 800, flexShrink: 0,
                }}>
                  {s.n}
                </div>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                    {s.icon} {t(s.title)}
                  </div>
                  <div style={{ fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    {t(s.desc)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Supported Diets */}
        <div className="about-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3 style={{ margin: 0 }}>{t('account.diets.title')}</h3>
            <SourcesLink
              compact
              label={t('account.diets.sourcesLabel')}
              title={t('account.diets.sourcesTitle')}
              topics={topicsForGoals(HEALTH_GOALS.map(g => g.id))}
              intro={HEALTH_GOALS.map(g => `${g.icon} ${g.id}: ${g.definition}`).join('\n\n')}
              onViewAll={onViewReferences}
            />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {DIETS.map(d => (
              <span key={d} className="badge badge-green" style={{ fontSize: 15, padding: '5px 12px' }}>{t(d)}</span>
            ))}
          </div>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.5 }}>
            {t('account.diets.note')}
          </p>
        </div>

        {/* Sources & References */}
        {onViewReferences && (
          <div className="about-section">
            <h3>{t('account.refs.title')}</h3>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {t('account.refs.body')}
            </p>
            <button className="btn btn-outline" style={{ width: '100%', marginTop: 10 }} onClick={onViewReferences}>
              {t('account.refs.open')}
            </button>
          </div>
        )}

        {/* Health Disclaimer */}
        <div className="about-section">
          <h3>{t('account.health.title')}</h3>
          <div className="about-legal">
            <p><strong>{t('legal.healthDisclaimer')}</strong></p>
            <p>
              {t('account.health.body')}
            </p>
          </div>
        </div>

        {/* Privacy */}
        <div className="about-section">
          <h3>{t('account.privacy.title')}</h3>
          <p>
            {t('account.privacy.body')}
          </p>
        </div>

        {/* Dietary Preferences */}
        {user && onSavePreferences && (
          <DietaryPreferencesSection
            dietaryPreferences={dietaryPreferences || {}}
            onSave={onSavePreferences}
          />
        )}

        {/* Marketing Email Consent */}
        {user && onSaveMarketingConsent && (
          <MarketingConsentSection
            marketingEmailConsent={marketingEmailConsent}
            onSave={onSaveMarketingConsent}
          />
        )}

        {/* Subscription (iOS: Apple In-App Purchase) */}
        {user && subscription && (
          <div className="about-section">
            <h3>{t('account.sub.title')}</h3>
            <div style={{ padding: '14px 16px', background: 'var(--gray-50)', borderRadius: 14, border: '1px solid var(--gray-200)' }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{t('account.sub.current')}</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--green-dark)', marginTop: 2 }}>
                {planDisplayName(subscription.plan, t)}
              </div>
              {subscription.plan !== 'free' && subscription.source === 'stripe' && (
                <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>
                  {t('account.sub.stripe')}
                </p>
              )}
              {subscription.plan !== 'free' && subscription.source === 'manual' && (
                <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>
                  {t('account.sub.manual')}
                </p>
              )}
              {subscription.plan !== 'free' && subscription.source === 'apple' && (
                <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>
                  {subscription.store === 'google'
                    ? t('account.sub.apple.onGoogle')
                    : t('account.sub.apple')}
                </p>
              )}
              {subscription.plan !== 'free' && subscription.source === 'google' && (
                <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.5 }}>
                  {subscription.store === 'apple'
                    ? t('account.sub.google.onApple')
                    : t('account.sub.google')}
                </p>
              )}
              {subscription.message && (
                <p role="status" style={{ fontSize: 14, color: 'var(--green-dark)', marginTop: 6, fontWeight: 600 }}>{subscription.message}</p>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              {subscription.plan === 'free' && subscription.onViewPlans && (
                <button className="btn btn-primary" style={{ width: '100%' }} onClick={subscription.onViewPlans}>{t('account.sub.seePlans')}</button>
              )}
              {(subscription.source === 'apple' || subscription.source === 'google') && subscription.onManage && (
                <button className="btn btn-outline" style={{ width: '100%' }} onClick={subscription.onManage}>{t('account.sub.manage')}</button>
              )}
              {subscription.onRestore && (
                <button className="btn btn-ghost" style={{ width: '100%' }} onClick={subscription.onRestore} disabled={subscription.busy}>
                  {subscription.busy ? t('account.sub.restoring') : t('account.sub.restore')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Account */}
        {user && (
          <div className="about-section">
            <h3>{t('account.acct.title')}</h3>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '14px 16px', background: 'var(--gray-50)', borderRadius: 14, border: '1px solid var(--gray-200)' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{t('account.acct.signedInAs')}</div>
                <div style={{ fontSize: 15, color: 'var(--text-muted)', marginTop: 2, overflowWrap: 'anywhere' }}>{user.email}</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                disabled={signingOut}
                aria-busy={signingOut || undefined}
                style={{
                  background: 'var(--red-bg)', color: 'var(--red)', border: 'none', borderRadius: 10,
                  // Same look; taller hit area (Apple HIG 44pt minimum) and no tap delay.
                  padding: '8px 14px', minHeight: 44, minWidth: 88, fontSize: 15, fontWeight: 700,
                  cursor: signingOut ? 'default' : 'pointer', opacity: signingOut ? 0.6 : 1,
                  touchAction: 'manipulation', flexShrink: 0, fontFamily: 'var(--font)',
                }}
              >
                {signingOut ? t('account.acct.signingOut') : t('account.acct.signOut')}
              </button>
            </div>
            <button
              onClick={() => setShowDeleteModal(true)}
              style={{ marginTop: 12, width: '100%', background: 'none', color: 'var(--red)', border: '1px solid var(--red)', borderRadius: 10, padding: '11px 14px', fontSize: 16, fontWeight: 700, cursor: 'pointer' }}
            >
              {t('account.acct.delete')}
            </button>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
              {t('account.acct.deleteNote')}
            </p>
          </div>
        )}

        {/* Contact */}
        <div className="about-section">
          <h3>{t('account.contact.title')}</h3>
          <div className="about-contact">
            <p>
              {t('account.contact.body')}
            </p>
            <a
              href="mailto:admin@old2new.app"
              onClick={(e) => { e.preventDefault(); window.open('mailto:admin@old2new.app'); }}
              style={{
                display: 'inline-block', marginTop: 10,
                background: 'var(--green-pale)',
                color: 'var(--green-dark)',
                border: '1px solid var(--green-light)',
                borderRadius: 12, padding: '10px 20px',
                fontSize: 17, fontWeight: 700, textDecoration: 'none',
                cursor: 'pointer',
              }}
            >
              ✉️ admin@old2new.app
            </a>
            <p style={{ marginTop: 14, color: 'var(--text-muted)', fontSize: 15 }}>
              {t('account.contact.independent')}
            </p>
          </div>
        </div>

      </div>

      <div className="footer-disclaimer">
        <p>{t('legal.shortDisclaimer')}</p>
      </div>

      {showDeleteModal && user && (
        <DeleteAccountModal
          email={user.email}
          hasAppleSubscription={subscription?.source === 'apple'}
          hasGoogleSubscription={subscription?.source === 'google'}
          onCancel={() => setShowDeleteModal(false)}
          onConfirmed={handleAccountDeleted}
        />
      )}
    </div>
  )
}
