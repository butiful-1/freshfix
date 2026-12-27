// Pure builders for the shopping list's copy / share / print text, so the
// language handling is testable. Item text (ingredients) is never translated:
// it belongs to the recipe and stays in the recipe's own language.
import { translate } from './i18n/index.jsx'

export const CATEGORY_KEYS = {
  produce: 'shopping.cat.produce',
  protein: 'shopping.cat.protein',
  dairy: 'shopping.cat.dairy',
  pantry: 'shopping.cat.pantry',
  other: 'shopping.cat.other',
}

export function categoryLabel(cat, lang) {
  return CATEGORY_KEYS[cat] ? translate(lang, CATEGORY_KEYS[cat]) : cat
}

function nonEmptyCategories(result) {
  return Object.entries(result?.shoppingList || {}).filter(([, items]) => items?.length > 0)
}

function recipeName(result, lang) {
  return result?.transformedRecipe?.name || translate(lang, 'shopping.defaultRecipe')
}

// "Servings: 2" — quantities on the list are for this many servings.
export function servingsLine(result, lang) {
  const n = Number(result?.transformedRecipe?.servings)
  return Number.isFinite(n) && n > 0 ? translate(lang, 'results.text.servings', { value: n }) : ''
}

export function buildShoppingListText(result, lang) {
  const sv = servingsLine(result, lang)
  const lines = [translate(lang, 'shopping.copyHeader', { name: recipeName(result, lang) }) + (sv ? `\n${sv}` : '') + '\n']
  nonEmptyCategories(result).forEach(([cat, items]) => {
    lines.push(`${categoryLabel(cat, lang)}:`)
    items.forEach(item => lines.push(`  • ${item}`))
    lines.push('')
  })
  lines.push(translate(lang, 'shopping.madeWith'))
  return lines.join('\n')
}

export function buildShoppingListShareText(result, lang) {
  const sv = servingsLine(result, lang)
  const lines = [translate(lang, 'shopping.shareHeader', { name: recipeName(result, lang) }) + (sv ? `\n${sv}` : '') + '\n']
  nonEmptyCategories(result).forEach(([cat, items]) => {
    lines.push(`${categoryLabel(cat, lang)}: ${items.join(', ')}`)
  })
  return lines.join('\n')
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function buildShoppingListHtml(result, lang) {
  const parts = [`<h1>${esc(translate(lang, 'shopping.copyHeader', { name: recipeName(result, lang) }))}</h1>`]
  const sv = servingsLine(result, lang)
  if (sv) parts.push(`<p>${esc(sv)}</p>`)
  nonEmptyCategories(result).forEach(([cat, items]) => {
    parts.push(`<h2>${esc(categoryLabel(cat, lang))}</h2>`)
    parts.push(`<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`)
  })
  parts.push(`<p>${esc(translate(lang, 'shopping.madeWith'))}</p>`)
  return parts.join('\n')
}
