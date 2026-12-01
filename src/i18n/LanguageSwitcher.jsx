import { useI18n, LANGUAGES } from './index.jsx'

// Two side-by-side buttons: "English" | "Español". Every button is >= 44px tall
// and the selected language is marked with aria-pressed AND a visible check +
// filled style (not colour alone). Used on the welcome screen / landing page,
// the Transform screen and the account settings.
export default function LanguageSwitcher({ compact = false, label = true, style, testId = 'language-switcher' }) {
  const { lang, setLang, t } = useI18n()
  return (
    <div role="group" aria-label={t('language.groupLabel')} data-testid={testId} style={{ width: '100%', ...style }}>
      {label && (
        <p style={{ fontSize: 12, fontWeight: 700, color: '#6B7280', margin: '0 0 6px', textAlign: 'center' }}>
          {t('language.label')}
        </p>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        {LANGUAGES.map(({ code, label: name }) => {
          const selected = lang === code
          return (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={selected}
              data-testid={`lang-${code}`}
              onClick={() => setLang(code)}
              style={{
                flex: 1, minHeight: 44, padding: compact ? '8px 10px' : '10px 14px',
                borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: 'pointer',
                border: selected ? '2px solid #16A34A' : '1.5px solid #C2BAB0',
                background: selected ? '#16A34A' : '#fff',
                color: selected ? '#fff' : '#111827',
              }}
            >
              {selected ? '✓ ' : ''}{name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
