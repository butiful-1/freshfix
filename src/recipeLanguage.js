export const LANGUAGE_KEY = 'old2new_recipe_language'

export function loadRecipeLanguage(storage = globalThis.localStorage) {
  try { return storage?.getItem(LANGUAGE_KEY) === 'es' ? 'es' : 'en' } catch { return 'en' }
}

export function saveRecipeLanguage(lang, storage = globalThis.localStorage) {
  const next = lang === 'es' ? 'es' : 'en'
  try { storage?.setItem(LANGUAGE_KEY, next) } catch {}
  return next
}
