import { useState } from 'react'
import { useI18n } from '../i18n/index.jsx'
import { SourcesSheet } from './shared/SourcesLink.jsx'
import { HEALTH_GOALS, topicsForGoals } from '../data/healthGoals.js'

export default function DisclaimerPopup({ onAgree }) {
  const { t } = useI18n()
  const [showSources, setShowSources] = useState(false)
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="disclaimer-title">
      <div className="modal-sheet">
        <div className="modal-handle" />
        <div className="modal-icon">⚕️</div>
        <h2 className="modal-title" id="disclaimer-title">{t('legal.popup.title')}</h2>

        <div className="modal-body">
          <p><strong>{t('legal.healthDisclaimer')}</strong></p>
          <p>
            {t('legal.popup.p1')}
          </p>
          <p>
            {t('legal.popup.p2')}
          </p>
          <p>
            {t('legal.popup.agreeIntro')}
          </p>
          <p>
            {t('legal.popup.bullet1Pre')}<strong>{t('legal.popup.bullet1Bold')}</strong><br />
            {t('legal.popup.bullet2')}<br />
            {t('legal.popup.bullet3')}
          </p>
          <p>
            <button type="button" onClick={() => setShowSources(true)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--green-dark)', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--font)', fontSize: 14 }}>
              {t('legal.popup.sources')}
            </button>
          </p>
        </div>

        <button className="btn btn-primary" onClick={onAgree}>
          {t('legal.popup.agree')}
        </button>
      </div>
      {showSources && (
        <SourcesSheet
          title={t('legal.sourcesTitle')}
          topics={topicsForGoals(HEALTH_GOALS.map(g => g.id))}
          showMethodology
          onClose={() => setShowSources(false)}
        />
      )}
    </div>
  )
}
