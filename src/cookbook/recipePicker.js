// Choosing which saved recipes go into a personal cookbook.
// Pure helpers (no React) so the rules are easy to test.
import { recipeKey } from './cookbookImages.js'

export function recipeTitle(recipe, fallback = '') {
  return String(recipe?.transformedRecipe?.name || recipe?.originalName || fallback || '').trim()
}

// Lower-case and accent-free, so "pozole" finds "Pozole" and "cafe" finds "Café".
export function normalizeText(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

// [{ key, recipe, title }] in the saved order. The key is stable for a recipe.
export function pickerEntries(recipes, fallbackTitle = '') {
  return (recipes || []).map((recipe, i) => ({ key: recipeKey(recipe, i), recipe, title: recipeTitle(recipe, fallbackTitle) }))
}

// Every word typed must appear somewhere in the recipe name.
export function filterEntries(entries, query) {
  const words = normalizeText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return entries
  return entries.filter(e => {
    const hay = normalizeText(e.title)
    return words.every(w => hay.includes(w))
  })
}

// Selected recipes in their saved order. Anything not in `selectedKeys` is left out.
export function chooseRecipes(recipes, selectedKeys) {
  const set = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys)
  return (recipes || []).filter((r, i) => set.has(recipeKey(r, i)))
}

// "Select All" / "Deselect All" act on what is showing (all recipes when no search).
export function setMany(selected, keys, on) {
  const next = new Set(selected)
  for (const k of keys) { if (on) next.add(k); else next.delete(k) }
  return next
}
