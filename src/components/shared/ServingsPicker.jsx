import { useId } from 'react'
import { useI18n } from '../../i18n/index.jsx'
import { SERVING_OPTIONS } from '../../servings.js'

// "How many servings?" — four large buttons in a 2×2 grid (fits a 320 pt-wide
// phone with large text). Used on the recipe screen before generating, and on
// the results screen to rescale without generating again.
//
//   value          selected servings
//   onChange(n)
//   extraOption    a serving count outside 1/2/4/6 to offer too (the
//                  servings a saved recipe was originally written for)
//   title          heading text (defaults to "How many servings?")
export default function ServingsPicker({ value, onChange, extraOption = null, title, hint, disabled = false, testId = 'servings-picker' }) {
  const { t } = useI18n()
  const headingId = useId()
  const options = [...SERVING_OPTIONS]
  if (Number.isFinite(extraOption) && !options.includes(extraOption)) options.push(extraOption)

  const label = (n) => SERVING_OPTIONS.includes(n) ? t(`servings.option.${n}`) : t('servings.original')

  return (
    <div role="group" aria-labelledby={headingId} data-testid={testId} style={{ margin: '0 0 16px' }}>
      <p id={headingId} className="home-label" style={{ marginBottom: hint ? 4 : 8 }}>{title || t('servings.question')}</p>
      {hint && <p style={{ fontSize: 16, color: 'var(--text-muted)', margin: '0 0 10px', lineHeight: 1.45 }}>{hint}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {options.map(n => {
          const selected = value === n
          return (
            <button
              key={n}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              aria-label={n === 1 ? t('servings.optionAriaOne', { label: label(n) }) : t('servings.optionAria', { count: n, label: label(n) })}
              data-testid={`servings-${n}`}
              onClick={() => { if (!selected) onChange?.(n) }}
              style={{
                minHeight: 64, padding: '10px 8px', borderRadius: 14, cursor: disabled ? 'default' : 'pointer',
                border: selected ? '2px solid var(--green-dark)' : '2px solid var(--gray-200)',
                background: selected ? 'var(--green-pale)' : 'white',
                color: 'var(--text-primary)', fontFamily: 'var(--font)', textAlign: 'center',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                opacity: disabled ? 0.6 : 1, transition: 'border-color 0.15s, background 0.15s',
              }}
            >
              <span aria-hidden="true" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.1, color: selected ? 'var(--green-dark)' : 'var(--text-primary)' }}>
                {selected ? '✓ ' : ''}{n}
              </span>
              <span aria-hidden="true" style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.25, color: 'var(--text-secondary)' }}>
                {label(n)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
