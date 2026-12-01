import { useState } from 'react'
import { apiUrl } from '../apiBase'
import { supabase } from '../supabase'
import { useI18n } from '../i18n/index.jsx'

export default function ReportRecipeModal({ recipeName, recipeId, onClose }) {
  const { t } = useI18n()
  const [comments, setComments] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit() {
    setSubmitting(true)
    setError('')
    try {
      let userId = ''
      try {
        const { data } = await supabase.auth.getSession()
        userId = data?.session?.user?.id || ''
      } catch {}

      const res = await fetch(apiUrl('/api/report-recipe'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipeName, recipeId, userId, comments }),
      })
      const data = await res.json()
      if (data.ok) {
        setSubmitted(true)
      } else {
        setError(data.error || t('results.report.error'))
      }
    } catch {
      setError(t('results.report.error'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true">
      <div className="modal-sheet">
        <div className="modal-handle" />

        {submitted ? (
          <>
            <div style={{ textAlign: 'center', marginBottom: 20 }}>
              <div style={{
                width: 64, height: 64, borderRadius: 18,
                background: 'var(--green-pale)', margin: '0 auto 14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 32,
              }}>
                💚
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8, letterSpacing: -0.5 }}>
                {t('results.report.received')}
              </h2>
              <p style={{ fontSize: 15, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                {t('results.report.thanks')}
              </p>
            </div>
            <button className="btn btn-primary" onClick={onClose} style={{ width: '100%' }}>
              {t('results.report.done')}
            </button>
          </>
        ) : (
          <>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <div style={{
                width: 64, height: 64, borderRadius: 18,
                background: '#FFF3E0', margin: '0 auto 14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 32,
              }}>
                ⚠️
              </div>
              <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8, letterSpacing: -0.5 }}>
                {t('results.report.title')}
              </h2>
              <p style={{ fontSize: 15, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                {t('results.report.intro')}
              </p>
            </div>

            <textarea
              value={comments}
              onChange={e => setComments(e.target.value)}
              placeholder={t('results.report.placeholder')}
              rows={4}
              maxLength={2000}
              style={{ width: '100%', marginBottom: 12, resize: 'vertical' }}
            />

            {error && (
              <div className="error-msg" style={{ marginBottom: 12 }}>
                <span className="error-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <button
              className="btn btn-primary"
              onClick={handleSubmit}
              disabled={submitting}
              style={{ width: '100%', marginBottom: 10 }}
            >
              {submitting ? <><div className="spinner" /> {t('results.report.submitting')}</> : t('results.report.submit')}
            </button>
            <button
              className="btn btn-ghost"
              onClick={onClose}
              disabled={submitting}
              style={{ width: '100%', color: 'var(--text-muted)', fontSize: 13 }}
            >
              {t('results.report.cancel')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
