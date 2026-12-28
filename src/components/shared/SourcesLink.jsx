import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Browser } from '@capacitor/browser'
import { sourcesForTopics, SOURCE_TOPICS, localizedSubject, localizedTopic } from '../../data/healthSources.js'
import { NUTRITION_METHODOLOGY } from '../../healthDisclaimer.js'
import { useI18n } from '../../i18n/index.jsx'
import { isNativeApp } from '../../authRedirect.js'

// Opens an external URL. In the native app a plain <a target="_blank"> does
// nothing useful inside the WKWebView, so use the system browser sheet.
export function openExternal(url) {
  if (isNativeApp()) {
    Browser.open({ url }).catch(() => { window.open(url, '_blank') })
  } else {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

// Small "Sources" control that sits next to any health or nutrition
// statement and opens a sheet listing the authoritative sources behind it.
//   topics       — keys from SOURCE_TOPICS to pull sources for
//   label        — button text (default "Sources")
//   title        — sheet heading
//   intro        — optional sentence(s) shown above the list (e.g. a goal definition)
//   showMethodology — include the nutrition-estimate methodology paragraphs
//   onViewAll    — navigate to the central References page (in-app)
export default function SourcesLink({ topics = [], label, title, intro, showMethodology = false, onViewAll, style, compact = false }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const labelText = label ?? t('results.sources.default')
  const titleText = title ?? t('results.sources.default')
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="sources-link"
        style={{
          background: 'none', border: '1px solid var(--green-light)', color: 'var(--green-dark)',
          borderRadius: 999, padding: compact ? '6px 10px' : '6px 12px', minHeight: 36, fontSize: compact ? 13 : 14, fontWeight: 700,
          cursor: 'pointer', fontFamily: 'var(--font)', display: 'inline-flex', alignItems: 'center', gap: 4,
          lineHeight: 1.3, ...style,
        }}
      >
        <span aria-hidden="true">📚</span> {labelText}
      </button>
      {open && (
        <SourcesSheet
          topics={topics} title={titleText} intro={intro} showMethodology={showMethodology}
          onClose={() => setOpen(false)}
          onViewAll={onViewAll ? () => { setOpen(false); onViewAll() } : undefined}
        />
      )}
    </>
  )
}

export function SourcesSheet({ topics, title, intro, showMethodology, onClose, onViewAll }) {
  const { t } = useI18n()
  const sources = sourcesForTopics(topics)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Portaled to <body>: a position:fixed overlay rendered inside an animated
  // (transformed) screen container would be positioned relative to that
  // container and end up off-screen on long pages such as the results screen.
  return createPortal(
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={title} onClick={onClose} style={{ zIndex: 1500, justifyContent: 'center' }}>
      {/* Portaled outside the app column, so cap the sheet at the column's width
          (430px) and centre it on tablets and desktops. */}
      <div className="modal-sheet" onClick={e => e.stopPropagation()} style={{ maxHeight: '85vh', overflowY: 'auto', maxWidth: 430 }}>
        <div className="modal-handle" />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>📚 {title}</h2>
          <button type="button" onClick={onClose} aria-label={t('results.sources.close')} style={{ background: 'var(--gray-100)', border: 'none', borderRadius: 999, width: 30, height: 30, fontSize: 16, cursor: 'pointer' }}>✕</button>
        </div>

        {intro && (
          <p style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 12, whiteSpace: 'pre-line' }}>{intro}</p>
        )}

        {showMethodology && (
          <div style={{ background: 'var(--gray-50)', border: '1px solid var(--gray-200)', borderRadius: 12, padding: '12px 14px', marginBottom: 12 }}>
            <p style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}>{t('results.sources.methodHeading')}</p>
            {NUTRITION_METHODOLOGY.map((_line, i) => (
              <p key={i} style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 6 }}>{t(`results.methodology.${i + 1}`)}</p>
            ))}
          </div>
        )}

        <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
          {topics.filter(k => SOURCE_TOPICS[k]).map(k => localizedTopic(k, t)).join(' · ')}
        </p>

        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sources.map(s => (
            <li key={s.id} style={{ border: '1px solid var(--gray-200)', borderRadius: 12, padding: '10px 12px', background: 'white' }}>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 2 }}>{s.org}</div>
              <a
                href={s.url}
                onClick={(e) => { e.preventDefault(); openExternal(s.url) }}
                style={{ fontSize: 16, fontWeight: 700, color: 'var(--green-dark)', textDecoration: 'underline', lineHeight: 1.4 }}
              >
                {s.title} ↗
              </a>
              <div style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.45, marginTop: 4 }}>{localizedSubject(s, t)}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{t('results.sources.accessed', { date: s.accessed })}</div>
            </li>
          ))}
        </ul>

        <div className="disclaimer-badge" style={{ margin: '0 0 12px' }}>
          <span className="disclaimer-badge-icon">⚕️</span>
          <p>{t('results.healthDisclaimer')}</p>
        </div>

        {onViewAll && (
          <button type="button" className="btn btn-outline" style={{ width: '100%', marginBottom: 8 }} onClick={onViewAll}>
            {t('results.sources.viewAll')}
          </button>
        )}
        <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={onClose}>{t('results.sources.close')}</button>
      </div>
    </div>,
    document.body
  )
}
