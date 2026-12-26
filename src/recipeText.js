// Pure builders for the text produced by Share, Copy and Print. Labels and
// headings follow the CURRENT UI language; the recipe body (name, ingredients,
// instructions, swap text) stays in whatever language the recipe is written in.
import { translate } from './i18n/index.jsx'
import { sanitizePublicRecipe } from './publicRecipe.js'

// Diet ids returned by the model are English strings. Map to our own keys.
const DIET_KEYS = {
  'GLP-1 Friendly': 'results.diet.glp1',
  'Keto': 'results.diet.keto',
  'Mediterranean': 'results.diet.mediterranean',
  'High Protein': 'results.diet.highProtein',
  'Low Sugar': 'results.diet.lowSugar',
  'Low Calorie': 'results.diet.lowCalorie',
  'Diabetic Friendly': 'results.diet.diabeticFriendly',
}

export function dietLabel(lang, id) {
  const key = DIET_KEYS[id]
  return key ? translate(lang, key) : id
}

const RESTRICTION_KEYS = {
  noPeanuts: 'results.restrict.noPeanuts',
  noNuts: 'results.restrict.noNuts',
  dairyFree: 'results.restrict.dairyFree',
  glutenFree: 'results.restrict.glutenFree',
  noPork: 'results.restrict.noPork',
  vegan: 'results.restrict.vegan',
  noEggs: 'results.restrict.noEggs',
  noShellfish: 'results.restrict.noShellfish',
  noSoy: 'results.restrict.noSoy',
  noSesame: 'results.restrict.noSesame',
  noFish: 'results.restrict.noFish',
}

// Returns { avoid, check } strings, or null when there is nothing to show.
export function restrictionsNotice(lang, ids) {
  if (!Array.isArray(ids)) return null
  const names = ids.filter(id => RESTRICTION_KEYS[id]).map(id => translate(lang, RESTRICTION_KEYS[id]))
  if (!names.length) return null
  return {
    avoid: translate(lang, 'results.restrict.builtToAvoid', { list: names.join(', ') }),
    check: translate(lang, 'results.restrict.check'),
  }
}

// Text used by navigator.share / clipboard from the results screen.
export function buildShareText(result, lang) {
  const tr = (k, v) => translate(lang, k, v)
  const name = result?.transformedRecipe?.name || tr('results.defaultName')
  const diets = (result?.diets || []).map(d => dietLabel(lang, d))
  const calLine = tr('results.text.shareCalories', { cal: result?.caloriesAfter }) + (diets.length ? ` · ${diets.join(', ')}` : '')
  return `${tr('results.text.shareHeader')}\n\n${name}\n${calLine}\n\n${tr('results.text.shareFooter')}\n${tr('results.text.shareDisclaimer')}`
}

function macroRows(result, lang) {
  const m = result?.macros
  if (!m?.before && !m?.after) return []
  return [['protein', 'results.macro.protein'], ['carbs', 'results.macro.carbs'], ['fat', 'results.macro.fat'], ['fiber', 'results.macro.fiber']]
    .map(([k, labelKey]) => ({ label: translate(lang, labelKey), before: m?.before?.[k] || 0, after: m?.after?.[k] || 0 }))
}

// Full plain-text recipe (Copy).
export function buildRecipeText(result, lang) {
  const tr = (k, v) => translate(lang, k, v)
  const r = result?.transformedRecipe || {}
  const lines = []
  lines.push(r.name || tr('results.defaultName'))
  if (result?.originalName) lines.push(tr('results.text.originalLine', { name: result.originalName }))
  const diets = (result?.diets || []).map(d => dietLabel(lang, d))
  if (diets.length) lines.push(tr('results.text.diets', { list: diets.join(', ') }))
  const meta = []
  if (r.servings) meta.push(tr('results.text.servings', { value: r.servings }))
  if (r.prepTime) meta.push(tr('results.text.prep', { value: r.prepTime }))
  if (r.cookTime) meta.push(tr('results.text.cook', { value: r.cookTime }))
  if (meta.length) lines.push(meta.join(' · '))
  if (typeof result?.caloriesBefore === 'number' && typeof result?.caloriesAfter === 'number') {
    lines.push(tr('results.text.caloriesLine', { before: result.caloriesBefore, after: result.caloriesAfter }))
  }
  const notice = restrictionsNotice(lang, result?.appliedRestrictions)
  if (notice) lines.push('', notice.avoid, notice.check)

  if (r.ingredients?.length) {
    lines.push('', tr('results.ingredients').toUpperCase())
    for (const ing of r.ingredients) {
      lines.push(`- ${[ing.amount, ing.item].filter(Boolean).join(' ')}${ing.note ? ` (${ing.note})` : ''}`)
    }
  }
  if (r.instructions?.length) {
    lines.push('', tr('results.instructions').toUpperCase())
    r.instructions.forEach((s, i) => lines.push(`${i + 1}. ${s}`))
  }
  if (result?.ingredientSwaps?.length) {
    lines.push('', tr('results.swapsLabel').toUpperCase())
    for (const s of result.ingredientSwaps) lines.push(`- ${s.original} → ${s.swapped}${s.reason ? ` (${s.reason})` : ''}`)
  }
  const macros = macroRows(result, lang)
  if (macros.length) {
    lines.push('', tr('results.text.macrosHeading'))
    for (const m of macros) lines.push(tr('results.text.macroLine', { label: m.label, before: m.before, after: m.after }))
  }
  lines.push('', tr('results.aiNotice'), tr('results.healthDisclaimer'), '', tr('results.text.shareFooter'))
  return lines.join('\n')
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

// Printable HTML document (Print).
export function buildPrintHtml(result, lang) {
  const tr = (k, v) => translate(lang, k, v)
  const e = escapeHtml
  const r = result?.transformedRecipe || {}
  const title = r.name || tr('results.defaultName')
  const diets = (result?.diets || []).map(d => dietLabel(lang, d))
  const meta = []
  if (r.servings) meta.push(tr('results.text.servings', { value: r.servings }))
  if (r.prepTime) meta.push(tr('results.text.prep', { value: r.prepTime }))
  if (r.cookTime) meta.push(tr('results.text.cook', { value: r.cookTime }))
  const notice = restrictionsNotice(lang, result?.appliedRestrictions)
  const macros = macroRows(result, lang)
  const html = []
  html.push(`<!doctype html><html lang="${lang === 'es' ? 'es' : 'en'}"><head><meta charset="utf-8"><title>${e(title)} — ${e(tr('results.text.printTitleSuffix'))}</title>`)
  html.push('<style>body{font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#222;line-height:1.5}h1{font-size:26px;margin-bottom:4px}h2{font-size:15px;letter-spacing:.5px;margin:22px 0 8px;text-transform:uppercase}.meta{color:#555;font-size:14px}.note{background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:8px 12px;font-size:13px;margin:12px 0}.small{font-size:12px;color:#555}li{margin-bottom:4px}</style></head><body>')
  html.push(`<h1>${e(title)}</h1>`)
  if (result?.originalName) html.push(`<div class="meta">${e(tr('results.text.originalLine', { name: result.originalName }))}</div>`)
  if (diets.length) html.push(`<div class="meta">${e(tr('results.text.diets', { list: diets.join(', ') }))}</div>`)
  if (meta.length) html.push(`<div class="meta">${e(meta.join(' · '))}</div>`)
  if (typeof result?.caloriesBefore === 'number' && typeof result?.caloriesAfter === 'number') {
    html.push(`<div class="meta">${e(tr('results.text.caloriesLine', { before: result.caloriesBefore, after: result.caloriesAfter }))}</div>`)
  }
  if (notice) html.push(`<div class="note"><strong>${e(notice.avoid)}</strong><br>${e(notice.check)}</div>`)
  if (r.ingredients?.length) {
    html.push(`<h2>${e(tr('results.ingredients'))}</h2><ul>`)
    for (const ing of r.ingredients) html.push(`<li>${e([ing.amount, ing.item].filter(Boolean).join(' '))}${ing.note ? ` <span class="small">(${e(ing.note)})</span>` : ''}</li>`)
    html.push('</ul>')
  }
  if (r.instructions?.length) {
    html.push(`<h2>${e(tr('results.instructions'))}</h2><ol>`)
    for (const s of r.instructions) html.push(`<li>${e(s)}</li>`)
    html.push('</ol>')
  }
  if (result?.ingredientSwaps?.length) {
    html.push(`<h2>${e(tr('results.swapsLabel'))}</h2><ul>`)
    for (const s of result.ingredientSwaps) html.push(`<li>${e(s.original)} → ${e(s.swapped)}${s.reason ? ` <span class="small">(${e(s.reason)})</span>` : ''}</li>`)
    html.push('</ul>')
  }
  if (macros.length) {
    html.push(`<h2>${e(tr('results.text.macrosHeading'))}</h2><ul>`)
    for (const m of macros) html.push(`<li>${e(tr('results.text.macroLine', { label: m.label, before: m.before, after: m.after }))}</li>`)
    html.push('</ul>')
  }
  html.push(`<p class="small">${e(tr('results.aiNotice'))}</p><p class="small">${e(tr('results.healthDisclaimer'))}</p><p class="small">${e(tr('results.text.shareFooter'))}</p>`)
  html.push('</body></html>')
  return html.join('')
}

// "Copy Full Recipe": the whole recipe as plain text for a Facebook group, a
// blog or a caption. Built ONLY from the public display fields
// (sanitizePublicRecipe), so it never carries the customer's own allergies,
// health goals, original text or AI notes written for them. Labels follow the
// recipe's language so a Spanish recipe copies as a Spanish post.
export function buildCopyText(recipe, { url = '', lang } = {}) {
  const r = sanitizePublicRecipe(recipe)
  if (!r) return ''
  const L = lang || r.language
  const tr = (k, v) => translate(L, k, v)
  const t = r.transformedRecipe
  const lines = []
  lines.push(`🌿 ${t.name || tr('results.defaultName')}`)
  const meta = []
  if (t.servings) meta.push(tr('results.text.servings', { value: t.servings }))
  if (t.prepTime) meta.push(tr('results.text.prep', { value: t.prepTime }))
  if (t.cookTime) meta.push(tr('results.text.cook', { value: t.cookTime }))
  if (meta.length) lines.push(meta.join(' · '))
  if (r.diets.length) lines.push(tr('share.copy.style', { list: r.diets.map(d => dietLabel(L, d)).join(', ') }))

  if (t.ingredients.length) {
    lines.push('', tr('results.ingredients').toUpperCase())
    for (const ing of t.ingredients) lines.push(`• ${[ing.amount, ing.item].filter(Boolean).join(' ')}${ing.note ? ` (${ing.note})` : ''}`)
  }
  if (t.instructions.length) {
    lines.push('', tr('results.instructions').toUpperCase())
    t.instructions.forEach((s, i) => lines.push(`${i + 1}. ${s}`))
  }
  if (r.ingredientSwaps.length) {
    lines.push('', tr('share.copy.swapsHeading').toUpperCase())
    for (const s of r.ingredientSwaps) lines.push(`• ${s.original} → ${s.swapped}${s.reason ? ` (${s.reason})` : ''}`)
  }
  const after = r.macros?.after
  if (r.caloriesAfter != null || after) {
    lines.push('', tr('share.copy.nutritionHeading').toUpperCase())
    const parts = []
    if (r.caloriesAfter != null) parts.push(tr('share.copy.calories', { cal: r.caloriesAfter }))
    for (const k of ['protein', 'carbs', 'fat', 'fiber']) {
      if (after?.[k] != null) parts.push(tr('share.copy.grams', { label: tr(`results.macro.${k}`), value: after[k] }))
    }
    lines.push(parts.join(' · '))
    lines.push(tr('share.copy.estimates'))
  }
  lines.push('')
  if (url) lines.push(tr('share.copy.link', { url }))
  lines.push(tr('share.copy.attribution'))
  return lines.join('\n')
}
