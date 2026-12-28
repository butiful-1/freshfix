import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/index.jsx'

// Step-by-step progress for a recipe transformation (usually 30–60 s, up to 2 min).
// Replaces the single "Transforming…" message and the early "Try Again" button,
// which restarted a request that was usually about to finish. The messages
// describe what the server is actually doing, in order; they are paced, not
// tied to server events.
export const STEP_KEYS = [
  'loading.step.reading',
  'loading.step.swaps',
  'loading.step.servings',
  'loading.step.checking',
  'loading.step.photo',
]
export const STEP_MS = 8000
export const STILL_WORKING_MS = 60000

export function stepIndexAt(elapsedMs) {
  return Math.min(STEP_KEYS.length - 1, Math.floor(elapsedMs / STEP_MS))
}

export default function LoadingProgress({ servings, onStartOver, onCancel }) {
  const { t } = useI18n()
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    const started = Date.now()
    const id = setInterval(() => setElapsed(Date.now() - started), 1000)
    return () => clearInterval(id)
  }, [])

  const step = stepIndexAt(elapsed)
  const stillWorking = elapsed >= STILL_WORKING_MS
  const count = servings || 4

  return (
    <div className="loading-overlay" role="dialog" aria-modal="true" aria-labelledby="loading-title">
      <div className="loading-overlay-icon" aria-hidden="true">🌿</div>
      <h2 id="loading-title">{t('common.transforming')}</h2>

      <ol className="loading-steps" aria-live="polite">
        {STEP_KEYS.map((key, i) => (
          <li key={key} className={i < step ? 'done' : i === step ? 'current' : 'todo'}>
            <span className="loading-step-mark" aria-hidden="true">{i < step ? '✓' : i === step ? '•' : ''}</span>
            <span>{t(key === 'loading.step.servings' && count === 1 ? 'loading.step.servingsOne' : key, { count })}</span>
          </li>
        ))}
      </ol>

      <p className="loading-expect">
        {stillWorking ? t('loading.stillWorking') : t('loading.expect')}
      </p>

      <div className="loading-actions">
        {stillWorking && (
          <button type="button" className="btn btn-outline loading-btn" onClick={onStartOver}>
            {t('loading.startOver')}
          </button>
        )}
        <button type="button" className="btn btn-ghost loading-btn" onClick={onCancel}>
          {t('common.backToRecipe')}
        </button>
      </div>
      {stillWorking && <p className="loading-note">{t('loading.startOverNote')}</p>}
    </div>
  )
}
