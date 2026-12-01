import { useState } from 'react'
import { useI18n } from '../i18n/index.jsx'
import SourcesLink from './shared/SourcesLink.jsx'
import { HEALTH_GOALS, topicsForGoals } from '../data/healthGoals.js'

const DIETS = [
  { id: 'GLP-1 Friendly', labelKey: 'onboarding.diet.glp1', icon: '💊' },
  { id: 'Keto', labelKey: 'onboarding.diet.keto', icon: '🥑' },
  { id: 'Mediterranean', labelKey: 'onboarding.diet.mediterranean', icon: '🫒' },
  { id: 'High Protein', labelKey: 'onboarding.diet.highProtein', icon: '💪' },
  { id: 'Low Sugar', labelKey: 'onboarding.diet.lowSugar', icon: '🍬' },
  { id: 'Low Calorie', labelKey: 'onboarding.diet.lowCalorie', icon: '🔥' },
  { id: 'Diabetic Friendly', labelKey: 'onboarding.diet.diabetic', icon: '❤️' },
]

export default function OnboardingScreen({ onComplete }) {
  const { t } = useI18n()
  const [selected, setSelected] = useState([])

  const toggle = (id) =>
    setSelected(prev => prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id])

  return (
    <div className="onboarding screen no-nav animate-in">
      <p className="onboarding-step">{t('onboarding.step')}</p>
      <h1 className="onboarding-title">{t('onboarding.title')}</h1>
      <p className="onboarding-sub">
        {t('onboarding.sub')}
      </p>
      <div style={{ marginBottom: 12 }}>
        <SourcesLink
          label={t('onboarding.sources.label')}
          title={t('onboarding.sources.title')}
          topics={topicsForGoals(HEALTH_GOALS.map(g => g.id))}
          intro={HEALTH_GOALS.map(g => `${g.icon} ${g.id}: ${g.definition}`).join('\n\n')}
        />
      </div>

      <div className="onboarding-grid">
        {DIETS.map(diet => (
          <button
            key={diet.id}
            className={`diet-btn ${selected.includes(diet.id) ? 'selected' : ''}`}
            onClick={() => toggle(diet.id)}
            type="button"
          >
            <span className="diet-icon">{diet.icon}</span>
            <span className="diet-label">{t(diet.labelKey)}</span>
          </button>
        ))}
      </div>

      <button
        className="btn btn-primary mt-16"
        onClick={() => onComplete(selected)}
      >
        {selected.length > 0 ? t('onboarding.go', { count: selected.length }) : t('onboarding.skipNow')}
      </button>

      <div className="onboarding-skip">
        <button type="button" onClick={() => onComplete([])}>
          {t('onboarding.skipStep')}
        </button>
      </div>
    </div>
  )
}
