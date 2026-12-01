// Recipe output language. English is the default; unknown values fall back to it.
export const RECIPE_LANGUAGES = { en: 'English', es: 'Spanish' }

export function normalizeLanguage(value) {
  return typeof value === 'string' && Object.hasOwn(RECIPE_LANGUAGES, value.toLowerCase())
    ? value.toLowerCase()
    : 'en'
}

// Appended to prompts so the single generation pass returns the whole recipe in
// the chosen language. JSON keys, numbers and imagePrompt stay as specified.
export function languageInstruction(lang) {
  if (normalizeLanguage(lang) !== 'es') return ''
  return `
LANGUAGE: Write every user-facing string in Spanish (Español): recipe name, originalName, ingredient items and notes, measurements (use natural Spanish units, e.g. "2 cucharadas", "1 taza"; keep the numeric quantities exactly as they would be in English), instructions, swap reasons, whyTheseSwaps, encouragement, prepTime/cookTime, and shopping list entries. Keep JSON keys exactly as specified. Keep "imagePrompt" in English. Do not mix English into the Spanish text. The healthcare-provider reminder must be in Spanish too.`
}
