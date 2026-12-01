import { useState } from 'react'
import { apiUrl } from '../apiBase'
import useDocumentHead from '../seo/useDocumentHead.js'
import { CONTACT_META, contactPageJsonLd } from '../seo/seoHelpers.js'
import { PublicHeader, PublicFooter } from './shared/PublicPageChrome.jsx'
import Old2NewCTA from './Old2NewCTA.jsx'
import { useI18n } from '../i18n/index.jsx'

const T   = '#111827'
const TM  = '#6B7280'
const SF  = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const SRF = 'Georgia, "Times New Roman", serif'

const labelStyle = { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6, fontFamily: SF }

// Static public page — same skeleton as AboutPage.jsx. Submits to
// api/contact.js (Resend-backed). On failure, the UI falls back to
// directing the visitor to email admin@old2new.app directly rather than
// leaving them stuck — never fakes success on a failed send.
export default function ContactPage({ onSignUp, onLogin }) {
  const { t } = useI18n()
  useDocumentHead({
    title: CONTACT_META.title,
    description: CONTACT_META.description,
    canonical: CONTACT_META.canonical,
    image: CONTACT_META.image,
    jsonLd: [contactPageJsonLd()],
  })

  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' })
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState(null) // null | 'success' | 'error'

  const handleChange = (field) => (e) => setForm(prev => ({ ...prev, [field]: e.target.value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setResult(null)
    try {
      const res = await fetch(apiUrl('/api/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      setResult(res.ok ? 'success' : 'error')
    } catch (err) {
      console.error('[Old2New] Contact form send failed:', err.message)
      setResult('error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ background: 'white', minHeight: '100vh', fontFamily: SF, overflowX: 'hidden' }}>
      <PublicHeader onSignUp={onSignUp} onLogin={onLogin} />

      <main style={{ maxWidth: 720, margin: '0 auto', padding: '0 0 40px' }}>
        {/* Breadcrumb */}
        <nav aria-label={t('publicpages.breadcrumb.label')} style={{ padding: '20px 20px 0' }}>
          <ol style={{ display: 'flex', flexWrap: 'wrap', gap: 6, listStyle: 'none', fontSize: 13, color: TM, fontFamily: SF }}>
            <li><a href="/" style={{ color: TM, textDecoration: 'none' }}>{t('publicpages.breadcrumb.home')}</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" style={{ color: T, fontWeight: 600 }}>{t('publicpages.contact.crumb')}</li>
          </ol>
        </nav>

        {/* Hero */}
        <header style={{ padding: '20px 20px 0' }}>
          <h1 style={{
            fontFamily: SRF, fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 700,
            color: T, letterSpacing: -1, lineHeight: 1.1, marginBottom: 12,
          }}>
            {t('publicpages.contact.title')}
          </h1>
          <p style={{ fontSize: 18, color: TM, lineHeight: 1.5, fontFamily: SF, marginBottom: 4 }}>
            {t('publicpages.contact.lead')}
          </p>
        </header>

        {/* Email */}
        <div className="blog-content" style={{ padding: '8px 20px 0' }}>
          <p>
            {t('publicpages.contact.emailUs')}{' '}
            <a href="mailto:admin@old2new.app">admin@old2new.app</a>
          </p>
        </div>

        {/* Form */}
        <div style={{ padding: '8px 20px 0' }}>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label style={labelStyle}>{t('publicpages.contact.name')}</label>
              <input type="text" value={form.name} onChange={handleChange('name')} placeholder={t('publicpages.contact.namePh')} autoComplete="name" disabled={submitting} required />
            </div>
            <div>
              <label style={labelStyle}>{t('publicpages.contact.email')}</label>
              <input type="email" value={form.email} onChange={handleChange('email')} placeholder={t('publicpages.contact.emailPlaceholder')} autoComplete="email" disabled={submitting} required />
            </div>
            <div>
              <label style={labelStyle}>{t('publicpages.contact.subject')}</label>
              <input type="text" value={form.subject} onChange={handleChange('subject')} placeholder={t('publicpages.contact.subjectPh')} disabled={submitting} required />
            </div>
            <div>
              <label style={labelStyle}>{t('publicpages.contact.message')}</label>
              <textarea value={form.message} onChange={handleChange('message')} placeholder={t('publicpages.contact.messagePh')} rows={6} disabled={submitting} required />
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: 4, minHeight: 52, fontSize: 16 }}>
              {submitting ? <><div className="spinner" /> {t('publicpages.contact.sending')}</> : t('publicpages.contact.send')}
            </button>

            {result === 'success' && (
              <div style={{
                display: 'flex', gap: 10, alignItems: 'flex-start',
                padding: '14px 16px',
                background: 'var(--green-bg)', border: '1px solid var(--green-pale)',
                borderRadius: 'var(--radius-sm)', color: 'var(--green-dark)',
                fontSize: 14, lineHeight: 1.5, fontFamily: SF,
              }}>
                <span style={{ fontSize: 18, flexShrink: 0, marginTop: 1 }}>✅</span>
                <span>{t('publicpages.contact.success', { email: form.email })}</span>
              </div>
            )}

            {result === 'error' && (
              <div className="error-msg">
                <span className="error-icon">⚠️</span>
                <span>
                  {t('publicpages.contact.error')}{' '}
                  <a href="mailto:admin@old2new.app" style={{ color: 'inherit', fontWeight: 700 }}>admin@old2new.app</a>
                </span>
              </div>
            )}
          </form>
        </div>

        {/* CTA — one shared component, not duplicated. */}
        <div style={{ padding: '28px 20px 0' }}>
          <Old2NewCTA />
        </div>
      </main>

      <PublicFooter />
    </div>
  )
}
