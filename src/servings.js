// Serving sizes: choosing how many servings to cook, and rescaling a recipe
// that is already on screen without generating it again (no recipe credit).
//
// Pure functions only (no React, no network), so every place that shows a
// recipe — results, saved recipes, Copy Full Recipe, the public share page,
// the shopping list and the cookbook PDF — sees the same numbers.
//
// How a rescaled recipe is stored (backwards compatible):
//   transformedRecipe.servings     the servings currently shown
//   transformedRecipe.ingredients  amounts for those servings
//   shoppingList                   quantities for those servings
//   servingScale = { base, baseIngredients, baseShoppingList }
//                                  the recipe exactly as it was written, so every
//                                  rescale starts from the original (no drift)
// Recipes saved before this feature have no servingScale; their own servings
// and ingredients are treated as the original.
//
// Nutrition is per serving, so it does not change when servings change.

export const SERVING_OPTIONS = [1, 2, 4, 6]
export const DEFAULT_SERVINGS = 4
export const MIN_SERVINGS = 1
export const MAX_SERVINGS = 12

// Integer 1–12, or null for anything else.
export function normalizeServings(v) {
  const n = typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? Number(v) : v
  return Number.isInteger(n) && n >= MIN_SERVINGS && n <= MAX_SERVINGS ? n : null
}

// Servings a recipe was written for, or null when unknown (very old recipes).
export function baseServingsOf(recipe) {
  const b = recipe?.servingScale?.base
  if (Number.isFinite(b) && b > 0) return b
  const s = Number(recipe?.transformedRecipe?.servings)
  return Number.isFinite(s) && s > 0 && s <= 1000 ? s : null
}

export function currentServingsOf(recipe) {
  const s = Number(recipe?.transformedRecipe?.servings)
  return Number.isFinite(s) && s > 0 && s <= 1000 ? s : null
}

export const canScale = (recipe) => baseServingsOf(recipe) != null && Array.isArray(recipe?.transformedRecipe?.ingredients)

// ── Numbers ─────────────────────────────────────────────────────────────

const VULGAR = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6 }
const VULGAR_CHARS = Object.keys(VULGAR).join('')
const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, half: 0.5,
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12, medio: 0.5, media: 0.5,
}

// One quantity at the start of `s`: "1 1/2", "1-1/2", "1½", "½", "3/4", "0.5", "1,5", "two".
const NUM_SRC = `(?:\\d+\\s*[${VULGAR_CHARS}]|\\d+(?:\\s+|-)\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d{1,2})?|[${VULGAR_CHARS}])`
const NUM_RE = new RegExp(`^${NUM_SRC}`)
const WORD_RE = new RegExp(`^(${Object.keys(WORD_NUMBERS).join('|')})\\b`, 'i')

function numberValue(tok) {
  tok = tok.trim()
  let m
  if ((m = new RegExp(`^(\\d+)\\s*([${VULGAR_CHARS}])$`).exec(tok))) return Number(m[1]) + VULGAR[m[2]]
  if ((m = /^(\d+)(?:\s+|-)(\d+)\/(\d+)$/.exec(tok))) return Number(m[3]) ? Number(m[1]) + Number(m[2]) / Number(m[3]) : null
  if ((m = /^(\d+)\/(\d+)$/.exec(tok))) return Number(m[2]) ? Number(m[1]) / Number(m[2]) : null
  if (VULGAR[tok] != null) return VULGAR[tok]
  if (/^\d+(?:[.,]\d{1,2})?$/.test(tok)) return Number(tok.replace(',', '.'))
  const w = WORD_NUMBERS[tok.toLowerCase()]
  return w ?? null
}

// Leading quantity (or range) of a string → { value, value2, rest } or null.
export function parseQuantity(text) {
  const s = String(text ?? '')
  const lead = /^\s*(?:about|approx\.?|approximately|aprox\.?|aproximadamente|unos|unas)?\s*/i.exec(s)[0]
  let i = lead.length
  const take = (from) => {
    const sub = s.slice(from)
    const m = NUM_RE.exec(sub) || WORD_RE.exec(sub)
    return m ? { tok: m[0], end: from + m[0].length } : null
  }
  const first = take(i)
  if (!first) return null
  const value = numberValue(first.tok)
  if (value == null || !(value > 0)) return null
  i = first.end
  let value2 = null
  const range = /^\s*(?:-|–|to|a)\s*/i.exec(s.slice(i))
  if (range) {
    const second = take(i + range[0].length)
    if (second) {
      const v2 = numberValue(second.tok)
      if (v2 != null && v2 > value) { value2 = v2; i = second.end }
    }
  }
  return { prefix: lead, value, value2, rest: s.slice(i) }
}

// Readable fractions, matched to real measuring tools:
//   cup   ¼ ⅓ ½ ⅔ ¾ (measuring cups)
//   spoon ⅛ ¼ ½ ¾   (measuring spoons — there is no ⅓ teaspoon)
//   count ¼ ½ ¾     (half an onion, ¾ of a can)
const TABLES = {
  cup: [[0, ''], [1 / 4, '1/4'], [1 / 3, '1/3'], [1 / 2, '1/2'], [2 / 3, '2/3'], [3 / 4, '3/4'], [1, '']],
  spoon: [[0, ''], [1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 2, '1/2'], [3 / 4, '3/4'], [1, '']],
  count: [[0, ''], [1 / 4, '1/4'], [1 / 2, '1/2'], [3 / 4, '3/4'], [1, '']],
}

export function formatNumber(n, { table = 'cup' } = {}) {
  if (!(n > 0)) return '0'
  const rows = TABLES[table] || TABLES.cup
  let whole = Math.floor(n + 1e-9)
  const frac = n - whole
  let best = rows[0], err = Infinity
  for (const cand of rows) { const e = Math.abs(frac - cand[0]); if (e < err - 1e-9) { err = e; best = cand } }
  if (best[0] === 1) { whole += 1; best = rows[0] }
  if (whole === 0 && !best[1]) return rows[1][1] // never round a real amount down to nothing
  if (!best[1]) return String(whole)
  return whole ? `${whole} ${best[1]}` : best[1]
}

const roundTo = (n, step) => Math.max(step, Math.round(n / step) * step)
const trimDecimal = (n) => String(Math.round(n * 10) / 10).replace(/\.0$/, '')

// ── Units ───────────────────────────────────────────────────────────────

// Each unit: dimension, size in a base unit (tsp for volume, oz / g for weight),
// and the words used to write it (style: abbreviated English, long English, Spanish).
const UNIT_DEFS = [
  { id: 'tsp', dim: 'spoon', size: 1, re: /^(?:tsps?\.?|teaspoons?|cucharaditas?|cdtas?\.?|cditas?\.?)(?![a-záéíóúñ])/i },
  { id: 'tbsp', dim: 'spoon', size: 3, re: /^(?:tbsps?\.?|tbs\.?|tbl\.?|tablespoons?|cucharadas?|cdas?\.?)(?![a-záéíóúñ])/i },
  { id: 'tbsp', dim: 'spoon', size: 3, re: /^T(?![A-Za-záéíóúñ])/ }, // capital T = tablespoon
  { id: 'cup', dim: 'spoon', size: 48, re: /^(?:cups?|c\.|tazas?)(?![a-záéíóúñ])/i },
  { id: 'floz', dim: 'other', re: /^(?:fl\.?\s?oz\.?|fluid\s+ounces?)(?![a-z])/i },
  { id: 'oz', dim: 'imperial', size: 1, re: /^(?:oz\.?|ounces?|onzas?)(?![a-záéíóúñ])/i },
  { id: 'lb', dim: 'imperial', size: 16, re: /^(?:lbs?\.?|pounds?|libras?)(?![a-záéíóúñ])/i },
  { id: 'g', dim: 'metric', size: 1, re: /^(?:g|gr|grams?|gramos?)(?![a-záéíóúñ])/i },
  { id: 'kg', dim: 'metric', size: 1000, re: /^(?:kg|kilos?|kilograms?|kilogramos?)(?![a-záéíóúñ])/i },
  { id: 'ml', dim: 'metricVol', size: 1, re: /^(?:ml|milliliters?|millilitres?|mililitros?)(?![a-záéíóúñ])/i },
  { id: 'l', dim: 'metricVol', size: 1000, re: /^(?:l|liters?|litres?|litros?)(?![a-záéíóúñ])/i },
]

const STYLE_WORDS = {
  abbr: { tsp: ['tsp', 'tsp'], tbsp: ['tbsp', 'tbsp'], cup: ['cup', 'cups'], oz: ['oz', 'oz'], lb: ['lb', 'lb'] },
  long: { tsp: ['teaspoon', 'teaspoons'], tbsp: ['tablespoon', 'tablespoons'], cup: ['cup', 'cups'], oz: ['ounce', 'ounces'], lb: ['pound', 'pounds'] },
  es: { tsp: ['cucharadita', 'cucharaditas'], tbsp: ['cucharada', 'cucharadas'], cup: ['taza', 'tazas'], oz: ['onza', 'onzas'], lb: ['libra', 'libras'] },
}

function unitStyle(word) {
  const w = word.toLowerCase()
  if (/^(cuchar|cdt|cdi|cda|taza|onza|libra|gramo|kilogramo|mililitro|litro)/.test(w)) return 'es'
  if (/^(teaspoon|tablespoon|ounce|pound)/.test(w)) return 'long'
  return 'abbr'
}

// "cups" vs "cup": English plural above 1; Spanish plural above 1 too (1 1/2 tazas).
const unitWord = (style, id, amount) => {
  const words = (STYLE_WORDS[style] || STYLE_WORDS.abbr)[id]
  if (!words) return id
  return amount > 1 + 1e-9 ? words[1] : words[0]
}

// Splits "2 cups chopped" → unit 'cup', words 'cups', tail ' chopped'.
function readUnit(rest) {
  const lead = /^\s*/.exec(rest)[0]
  const body = rest.slice(lead.length)
  for (const def of UNIT_DEFS) {
    const m = def.re.exec(body)
    if (m) return { def, word: m[0], style: unitStyle(m[0]), tail: body.slice(m[0].length), lead }
  }
  return null
}

// Volume in teaspoons → the most practical cup / tablespoon / teaspoon wording.
function formatSpoons(tsp, style) {
  const w = (id, n) => unitWord(style, id, n)
  if (tsp < 1 / 16) return style === 'es' ? 'una pizca' : 'a pinch'
  if (tsp >= 12) { // ¼ cup or more
    const cups = tsp / 48
    const nice = formatNumber(cups)
    const niceVal = numberValue(nice) ?? cups
    const leftover = tsp - niceVal * 48
    if (Math.abs(leftover) < 1.5 || cups >= 2) return `${nice} ${w('cup', niceVal)}`
    const under = Math.floor(cups * 4 + 1e-9) / 4 // nearest ¼ cup below, then tablespoons
    const tbsp = Math.round((tsp - under * 48) / 3)
    if (!under) return `${tbsp} ${w('tbsp', tbsp)}`
    if (!tbsp) return `${formatNumber(under)} ${w('cup', under)}`
    return `${formatNumber(under)} ${w('cup', under)} + ${tbsp} ${w('tbsp', tbsp)}`
  }
  if (tsp >= 3) { // tablespoons, to the half
    const tbsp = Math.round((tsp / 3) * 2) / 2
    return `${formatNumber(tbsp, { table: 'spoon' })} ${w('tbsp', tbsp)}`
  }
  // ⅛ only below a teaspoon; "1 1/8 tsp" is not a practical measure.
  const txt = formatNumber(tsp, { table: tsp >= 1 ? 'count' : 'spoon' })
  return `${txt} ${w('tsp', numberValue(txt) ?? tsp)}`
}

function formatImperial(oz, unitId, style) {
  const w = (id, n) => unitWord(style, id, n)
  if ((unitId === 'lb' && oz >= 12) || oz >= 32) { const lb = Math.round((oz / 16) * 4) / 4; return `${formatNumber(lb, { table: 'count' })} ${w('lb', lb)}` }
  const val = Math.max(0.5, oz >= 3 ? Math.round(oz) : Math.round(oz * 2) / 2)
  return `${formatNumber(val, { table: 'count' })} ${w('oz', val)}`
}

function formatMetric(base, dim, unitWord0) {
  const es = /gramo|litro/i.test(unitWord0)
  if (dim === 'metric') {
    if (base >= 1000) return `${trimDecimal(base / 1000)} kg`
    const g = base < 10 ? Math.max(1, Math.round(base)) : base < 500 ? roundTo(base, 5) : roundTo(base, 10)
    return es && /gramo/i.test(unitWord0) ? `${g} ${g === 1 ? 'gramo' : 'gramos'}` : `${g} g`
  }
  if (base >= 1000) return `${trimDecimal(base / 1000)} ${es ? 'litros' : 'L'}`
  const ml = base < 10 ? Math.max(1, Math.round(base)) : base < 500 ? roundTo(base, 5) : roundTo(base, 10)
  return `${ml} ml`
}

// ── Ingredient kinds (what does not scale in a straight line) ─────────────

// Amounts that stay as written: "to taste", a pinch, a dash, garnish, spray.
const FIXED_RE = /\b(to taste|as needed|for garnish|for serving|optional garnish|pinch|dash|splash|spray)\b|al gusto|una pizca|pizca|chorrito|para decorar|para servir|en aerosol|aceite en spray/i
// Seasonings, leaveners and strong flavourings: when making MORE, add less than
// a straight multiple (then taste). When making less, scale normally.
const SEASONING_RE = /\b(salt|kosher salt|sea salt|black pepper|white pepper|ground pepper|pepper flakes|red pepper flakes|cayenne|chili powder|chile powder|paprika|cumin|oregano|thyme|rosemary|sage|cinnamon|nutmeg|cloves? \(ground\)|ground (ginger|cloves|coriander|cardamom|mustard)|allspice|turmeric|curry|garlic powder|onion powder|italian seasoning|seasoning|spice|vanilla|extract|baking soda|baking powder|yeast|hot sauce|soy sauce|tamari|fish sauce|worcestershire|liquid smoke|bouillon)\b|\bsal\b|sal de mar|sal kosher|pimienta|comino|or[ée]gano|tomillo|romero|salvia|albahaca seca|canela|nuez moscada|jengibre molido|c[úu]rcuma|curry|ajo en polvo|cebolla en polvo|chile en polvo|chile seco molido|piment[óo]n|sazonador|especias?|vainilla|extracto|bicarbonato|polvo para hornear|levadura|salsa picante|salsa de soya|salsa inglesa|consom[ée] en polvo/i
// Produce that is sold whole is fine in halves; these are not.
const WHOLE_ONLY_RE = /\b(eggs?|egg whites?|egg yolks?|bay lea(f|ves)|cinnamon sticks?|cloves? of garlic|garlic cloves?|tortillas?|slices?|pita|buns?|rolls?|tea bags?|star anise|whole cloves?|huevos?|claras?|yemas?|hojas? de laurel|laurel|rajas? de canela|dientes?|rebanadas?|bolillos?|panes?)\b/i
const NOT_SEASONING_RE = /bell pepper|sweet pepper|jalape|poblano|serrano|chipotle|anaheim|pimiento|chile verde|chiles? (verdes?|frescos?)|pepperoncini|peppers\b/i

// Whole spices: counted like eggs, but added gently like seasonings.
const WHOLE_SPICE_RE = /\b(bay lea(f|ves)|cinnamon sticks?|star anise|whole cloves?|hojas? de laurel|laurel|rajas? de canela|anís estrella)\b/i

export function ingredientKind({ amount = '', item = '' } = {}) {
  const both = `${amount} ${item}`
  if (FIXED_RE.test(both)) return 'fixed'
  if (WHOLE_SPICE_RE.test(both)) return 'wholeSeasoning'
  if (WHOLE_ONLY_RE.test(both)) return 'whole'
  if (SEASONING_RE.test(item) && !NOT_SEASONING_RE.test(item)) return 'seasoning'
  return 'linear'
}

const isWhole = (kind) => kind === 'whole' || kind === 'wholeSeasoning'
const isSeasoning = (kind) => kind === 'seasoning' || kind === 'wholeSeasoning'

// Seasonings: ×2 → ×1.75, ×3 → ×2.5, ×6 → ×4.75. Down-scaling stays exact.
export function effectiveFactor(kind, factor) {
  if (isSeasoning(kind) && factor > 1) return 1 + (factor - 1) * 0.75
  return factor
}

// Singular/plural of the counted thing after a number: "1 clove", "2 cloves".
const COUNT_NOUNS = [
  ['clove', 'cloves'], ['egg', 'eggs'], ['can', 'cans'], ['slice', 'slices'], ['stalk', 'stalks'], ['sprig', 'sprigs'],
  ['tortilla', 'tortillas'], ['leaf', 'leaves'], ['head', 'heads'], ['package', 'packages'], ['jar', 'jars'], ['bag', 'bags'],
  ['piece', 'pieces'], ['stick', 'sticks'], ['bunch', 'bunches'], ['onion', 'onions'], ['lemon', 'lemons'], ['lime', 'limes'],
  ['tomato', 'tomatoes'], ['potato', 'potatoes'], ['carrot', 'carrots'], ['breast', 'breasts'], ['thigh', 'thighs'], ['fillet', 'fillets'],
  ['banana', 'bananas'], ['apple', 'apples'], ['zucchini', 'zucchini'],
  ['sheet', 'sheets'], ['strip', 'strips'], ['wedge', 'wedges'], ['ear', 'ears'], ['loaf', 'loaves'], ['bulb', 'bulbs'],
  ['scoop', 'scoops'], ['packet', 'packets'], ['pouch', 'pouches'], ['container', 'containers'], ['handful', 'handfuls'],
  ['biscuit', 'biscuits'], ['muffin', 'muffins'], ['pepper', 'peppers'], ['shallot', 'shallots'], ['avocado', 'avocados'],
  ['cucumber', 'cucumbers'], ['peach', 'peaches'], ['pear', 'pears'], ['orange', 'oranges'], ['date', 'dates'],
  ['patty', 'patties'], ['link', 'links'], ['shrimp', 'shrimp'], ['scallion', 'scallions'], ['jalapeño', 'jalapeños'],
  ['lámina', 'láminas'], ['tira', 'tiras'], ['pimiento', 'pimientos'], ['chile', 'chiles'], ['aguacate', 'aguacates'],
  ['manzana', 'manzanas'], ['naranja', 'naranjas'], ['pepino', 'pepinos'], ['calabacita', 'calabacitas'], ['bolsa', 'bolsas'],
  ['taza', 'tazas'], ['cucharada', 'cucharadas'], ['cucharadita', 'cucharaditas'],
  ['diente', 'dientes'], ['huevo', 'huevos'], ['lata', 'latas'], ['rebanada', 'rebanadas'], ['hoja', 'hojas'], ['rama', 'ramas'],
  ['paquete', 'paquetes'], ['pieza', 'piezas'], ['cebolla', 'cebollas'], ['limón', 'limones'], ['tomate', 'tomates'], ['papa', 'papas'],
  ['zanahoria', 'zanahorias'], ['pechuga', 'pechugas'], ['muslo', 'muslos'], ['filete', 'filetes'], ['clara', 'claras'], ['yema', 'yemas'],
]
const SINGULAR = new Map(), PLURAL = new Map()
for (const [s, p] of COUNT_NOUNS) { SINGULAR.set(p, s); PLURAL.set(s, p) }

// Adjusts the first counted noun within the first few words of `text`.
export function fixPlural(text, count) {
  const plural = count > 1 + 1e-9
  // "egg white(s)" / "egg yolk(s)": the second word carries the number.
  const egg = /\begg (white|yolk)s?\b/i
  if (egg.test(text)) return String(text).replace(egg, (m, part) => `${m.slice(0, 4)}${part}${plural ? 's' : ''}`)
  let seen = 0, done = false
  return String(text).replace(/\([^)]*\)|[A-Za-zÁÉÍÓÚÑáéíóúñü]+/g, (w) => {
    if (done || w.startsWith('(') || ++seen > 3) return w
    const lw = w.toLowerCase()
    const to = plural ? (PLURAL.get(lw) || (SINGULAR.has(lw) ? lw : null)) : (SINGULAR.get(lw) || (PLURAL.has(lw) ? lw : null))
    if (!to) return w
    done = true
    return w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to
  })
}

// ── Scaling one amount ──────────────────────────────────────────────────

function scaleValue(v, f, { kind, unit }) {
  const n = v * f
  if (!unit && isWhole(kind)) return Math.max(1, Math.round(n))
  return n
}

function formatCount(n, kind) {
  if (isWhole(kind)) return String(Math.max(1, Math.round(n)))
  if (n >= 10) return String(Math.round(n))
  return formatNumber(n, { table: 'count' })
}

function formatScaled(value, unit, kind) {
  if (!unit) return formatCount(value, kind)
  const def = unit.def
  if (def.dim === 'spoon') return formatSpoons(value * def.size, unit.style)
  if (def.dim === 'imperial') return formatImperial(value * def.size, def.id, unit.style)
  if (def.dim === 'metric' || def.dim === 'metricVol') return formatMetric(value * def.size, def.dim, unit.word)
  return `${formatNumber(value)} ${unit.word}`
}

// Scales the quantity at the start of a free-text amount ("1 1/2 cups",
// "2 (15 oz) cans", "170g (6 oz)", "2-3 cloves"). Returns the text unchanged
// when there is nothing to scale.
export function scaleAmountText(text, factor, { kind = 'linear' } = {}) {
  const s = String(text ?? '')
  if (!s.trim() || factor === 1 || !(factor > 0)) return s
  if (kind === 'fixed') return s
  const q = parseQuantity(s)
  if (!q) return s
  const f = effectiveFactor(kind, factor)
  // A number glued to its unit ("170g") or followed by one.
  const unit = readUnit(q.rest)
  // "un poco de sal", "una cebolla grande": a word number only counts in front
  // of a measuring unit ("dos tazas", "half a cup" is left as written).
  if (!/^\s*[\d½⅓⅔¼¾⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚]/.test(s.slice(q.prefix.length)) && !unit) return s
  const scaleOne = (v) => scaleValue(v, f, { kind, unit })
  const a = scaleOne(q.value)
  const b = q.value2 != null ? scaleOne(q.value2) : null

  if (unit && unit.def.dim !== 'other') {
    const first = formatScaled(a, unit, kind)
    if (first == null) return s // smaller than a pinch: leave as written
    let out
    if (b != null) {
      // Ranges keep one unit: "1-2 tbsp" → "2-3 1/2 tbsp" reads badly, so show the
      // two numbers in the first one's unit.
      const second = formatScaled(b, unit, kind)
      const unitOf = (x) => (x.match(/\s(\D.*)$/) || [])[1] || ''
      const firstNum = first.replace(/\s+\D.*$/, '')
      // Same unit at both ends: "1–2 tbsp". Different units: write both in full.
      out = !second ? first : unitOf(first) === unitOf(second) ? `${firstNum}–${second}` : `${first}–${second}`
    } else {
      out = first
    }
    // Secondary measure in brackets: "170g (6 oz)" → scale it too.
    const tail = unit.tail.replace(/\(\s*([^)]*?)\s*\)/, (m, inner) => `(${scaleAmountText(inner, factor, { kind })})`)
    return `${q.prefix}${out}${tail}`
  }

  // No measuring unit: a count ("2", "1 large", "2 (15 oz) cans", "3 cloves").
  // A bracketed size like "(15 oz)" describes the package and is left alone.
  const can = /^\s*(?:\([^)]*\)\s*)?(cans?|latas?|jars?|frascos?|packages?|paquetes?|pkgs?\.?|bags?|bolsas?|boxes?|cajas?)\b/i.test(q.rest)
  const whole = isWhole(kind) || /^\s*(?:\([^)]*\)\s*)?(cloves?|dientes?|slices?|rebanadas?|sticks?|ramas?|leaves|hojas?|eggs?|huevos?)\b/i.test(q.rest)
  const k = whole ? 'whole' : 'linear'
  const fmt = (v) => (can ? formatNumber(Math.max(0.5, Math.round(v * 2) / 2), { table: 'count' }) : formatCount(v, k))
  const lo = fmt(a), hi = b != null ? fmt(b) : null
  const out = hi != null && hi !== lo ? `${lo}–${hi}` : lo
  return `${q.prefix}${out}${fixPlural(q.rest, numberValue(hi ?? lo) ?? a)}`
}

export function scaleIngredient(ing, factor) {
  if (!ing || typeof ing !== 'object' || factor === 1) return ing
  const kind = ingredientKind(ing)
  if (ing.amount && String(ing.amount).trim()) {
    const amount = scaleAmountText(ing.amount, factor, { kind })
    // A bare count ("2") with the noun in the item ("large eggs"): keep the
    // item's singular/plural in step with the new number.
    const q = parseQuantity(amount)
    if (q && amount !== ing.amount && !/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(q.rest) && typeof ing.item === 'string') {
      return { ...ing, amount, item: fixPlural(ing.item, q.value2 ?? q.value) }
    }
    return { ...ing, amount }
  }
  // Some recipes put the quantity inside the item ("2 eggs, beaten").
  if (typeof ing.item === 'string' && parseQuantity(ing.item)) {
    return { ...ing, item: scaleAmountText(ing.item, factor, { kind }) }
  }
  return ing
}

// Shopping list lines: "1 lb lean ground turkey", "Ground turkey (1 lb)".
export function scaleShoppingItem(line, factor) {
  if (typeof line !== 'string' || factor === 1) return line
  const kind = ingredientKind({ item: line })
  if (kind === 'fixed') return line
  if (parseQuantity(line)) return scaleAmountText(line, factor, { kind })
  return line.replace(/\(\s*([^)]*?)\s*\)/, (m, inner) => (parseQuantity(inner) ? `(${scaleAmountText(inner, factor, { kind })})` : m))
}

// ── Scaling a whole recipe ──────────────────────────────────────────────

// Returns a copy of `recipe` written for `target` servings. Always rescales
// from the original amounts; choosing the original servings again restores the
// recipe exactly as written. Nutrition (per serving) is not touched.
export function scaleRecipe(recipe, target) {
  const n = normalizeServings(target) ?? (Number.isInteger(target) && target > 0 && target <= 1000 ? target : null)
  if (!recipe || !n || !canScale(recipe)) return recipe
  const tr = recipe.transformedRecipe
  const base = baseServingsOf(recipe)
  const baseIngredients = recipe.servingScale?.baseIngredients ?? tr.ingredients
  const baseShoppingList = recipe.servingScale?.baseShoppingList ?? recipe.shoppingList ?? null
  const factor = n / base
  const ingredients = factor === 1 ? baseIngredients : baseIngredients.map(i => scaleIngredient(i, factor))
  let shoppingList = baseShoppingList
  if (baseShoppingList && typeof baseShoppingList === 'object' && factor !== 1) {
    shoppingList = Object.fromEntries(Object.entries(baseShoppingList).map(([cat, items]) =>
      [cat, Array.isArray(items) ? items.map(x => scaleShoppingItem(x, factor)) : items]))
  }
  const out = {
    ...recipe,
    transformedRecipe: { ...tr, servings: n, ingredients },
    servingScale: { base, baseIngredients, baseShoppingList },
  }
  if (shoppingList != null || 'shoppingList' in recipe) out.shoppingList = shoppingList
  return out
}

// Sets a just-edited ingredient list (and the shopping list the server rebuilt
// for it) as the new original, e.g. after saving a recipe with edits.
export function rebaseRecipe(recipe) {
  if (!recipe?.transformedRecipe) return recipe
  const base = currentServingsOf(recipe)
  if (!base) { const { servingScale, ...rest } = recipe; return rest }
  return { ...recipe, servingScale: { base, baseIngredients: recipe.transformedRecipe.ingredients || [], baseShoppingList: recipe.shoppingList ?? null } }
}

// Kitchen guidance shown with a rescaled recipe (keys in i18n "servings.*").
//   pan:        smaller/larger pan, cooking time may change
//   oven:       keep the same oven temperature (baked dishes)
//   seasoning:  seasonings were scaled gently, taste and adjust
//   steps:      amounts written in the steps are for the original servings
export function scalingNotes(recipe) {
  const base = baseServingsOf(recipe)
  const cur = currentServingsOf(recipe)
  if (!base || !cur || base === cur) return []
  const notes = [cur < base ? 'servings.note.smaller' : 'servings.note.larger']
  const steps = (recipe.transformedRecipe?.instructions || []).join(' ')
  if (/\b(bake|baking|oven|roast)\b|horn(o|ea|ear|eando)|asa(r|do) al horno/i.test(steps)) notes.push('servings.note.oven')
  const baseIngredients = recipe.servingScale?.baseIngredients ?? recipe.transformedRecipe?.ingredients ?? []
  if (cur > base && baseIngredients.some(i => ingredientKind(i) === 'seasoning')) notes.push('servings.note.seasoning')
  const MEASURE_IN_STEP = /\d\s*(?:\/\d+\s*)?(?:cups?|tbsp|tsp|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g\b|grams?|ml|tazas?|cucharad(?:a|ita)s?|gramos?|onzas?|libras?)/i
  if (MEASURE_IN_STEP.test(steps)) notes.push('servings.note.steps')
  return notes
}
