// Shared English / Español translations for ALL Old2New interface text.
//
// One language preference app-wide, stored under the same localStorage key the
// recipe-language selector already used ('old2new_recipe_language'), so people
// who previously chose Español keep it. Default is English.
//
// Usage (components):   const { t, lang, setLang } = useI18n();  t('home.title')
//                        t('results.servings', { count: 4 })
// Usage (plain modules): import { translate } from '../i18n'; translate(lang, 'key', vars)
//
// Messages live in src/i18n/messages/{en,es}/<namespace>.js as flat objects whose
// keys start with the namespace ("home.title"). __tests__/i18n.test.js enforces
// that en and es have identical keys and that every t('...') used in src exists.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { loadRecipeLanguage, saveRecipeLanguage, LANGUAGE_KEY } from '../recipeLanguage.js'
import { en, es } from './messages/index.js'

export const MESSAGES = { en, es }
export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
]

export function normalizeLang(value) {
  return value === 'es' ? 'es' : 'en'
}

function interpolate(str, vars) {
  if (!vars) return str
  return str.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])))
}

// Falls back to English, then to the key itself, so a missing string is visible
// in development but never blank in production.
export function translate(lang, key, vars) {
  const l = normalizeLang(lang)
  const raw = MESSAGES[l][key] ?? MESSAGES.en[key] ?? key
  return interpolate(raw, vars)
}

const I18nContext = createContext({
  lang: 'en',
  setLang: () => {},
  t: (key, vars) => translate('en', key, vars),
})

export function I18nProvider({ children, initialLang }) {
  const [lang, setLangState] = useState(() => normalizeLang(initialLang ?? loadRecipeLanguage()))

  const setLang = useCallback((next) => {
    setLangState(saveRecipeLanguage(normalizeLang(next)))
  }, [])

  // Keep <html lang> accurate (screen readers, browser translation prompts).
  useEffect(() => {
    try { document.documentElement.lang = lang } catch {}
  }, [lang])

  // Keep multiple tabs in sync.
  useEffect(() => {
    const onStorage = (e) => { if (e.key === LANGUAGE_KEY) setLangState(normalizeLang(e.newValue)) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const value = useMemo(() => ({
    lang,
    setLang,
    t: (key, vars) => translate(lang, key, vars),
  }), [lang, setLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}
