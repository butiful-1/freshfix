// Serving sizes: choosing servings before generating, and rescaling afterwards
// on the device (no AI call, no recipe credit). External calls are mocked —
// no paid generation runs here.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { openGate } from './helpers/usageFakes.js'
import {
  SERVING_OPTIONS, DEFAULT_SERVINGS, normalizeServings, parseQuantity, formatNumber, scaleAmountText,
  scaleIngredient, scaleShoppingItem, scaleRecipe, rebaseRecipe, scalingNotes, ingredientKind,
  baseServingsOf, currentServingsOf, canScale, fixPlural,
} from '../src/servings.js'
import { sanitizePublicRecipe } from '../src/publicRecipe.js'
import { buildCopyText, buildPrintHtml, buildRecipeText } from '../src/recipeText.js'
import { buildShoppingListText } from '../src/shoppingListText.js'
import { monthlyLimitFor, PLAN_LIMITS } from '../src/planLimits.js'
import { en, es } from '../src/i18n/messages/index.js'

const amt = (amount, item, f) => scaleIngredient({ amount, item, note: '' }, f).amount

// A typical generated recipe for 4.
const recipe4 = () => ({
  id: 1700000000000,
  usageId: '11111111-2222-4333-8444-555555555555',
  language: 'en',
  transformedRecipe: {
    name: 'Mediterranean Diet Chicken Enchiladas', servings: 4, prepTime: '15 mins', cookTime: '30 mins',
    ingredients: [
      { amount: '1 lb', item: 'boneless chicken breast', note: '' },
      { amount: '2 cups', item: 'green enchilada sauce', note: '' },
      { amount: '8', item: 'corn tortillas', note: '' },
      { amount: '1 (15 oz) can', item: 'black beans, rinsed', note: '' },
      { amount: '2', item: 'large eggs', note: '' },
      { amount: '1 tsp', item: 'ground cumin', note: '' },
      { amount: '1/2 tsp', item: 'salt', note: '' },
      { amount: 'to taste', item: 'black pepper', note: '' },
      { amount: '2 tbsp', item: 'olive oil', note: 'instead of lard' },
      { amount: '1/2 cup', item: 'shredded Monterey Jack', note: '' },
    ],
    instructions: ['Preheat the oven to 375°F.', 'Bake 20 minutes.'],
  },
  shoppingList: { protein: ['1 lb boneless chicken breast'], pantry: ['2 cans black beans', 'Corn tortillas (8)', 'Salt'], produce: ['Cilantro'] },
  caloriesBefore: 620, caloriesAfter: 410,
  macros: { before: { protein: 30, carbs: 50, fat: 32, fiber: 4 }, after: { protein: 34, carbs: 38, fat: 14, fiber: 9 } },
  diets: ['Mediterranean'],
  ingredientSwaps: [{ original: 'lard', swapped: 'olive oil', reason: 'Less saturated fat.' }],
})

describe('serving options', () => {
  it('offers 1 / 2 / 4 / 6 and keeps 4 (the usual recipe size) as the default', () => {
    expect(SERVING_OPTIONS).toEqual([1, 2, 4, 6])
    expect(DEFAULT_SERVINGS).toBe(4)
  })
  it('accepts only whole numbers 1–12', () => {
    expect(normalizeServings(2)).toBe(2)
    expect(normalizeServings('6')).toBe(6)
    for (const bad of [0, -1, 13, 2.5, '2 people', null, undefined, {}, NaN]) expect(normalizeServings(bad)).toBeNull()
  })
})

describe('reading quantities', () => {
  it('reads whole numbers, fractions, mixed numbers, unicode fractions, decimals and ranges', () => {
    expect(parseQuantity('2 cups').value).toBe(2)
    expect(parseQuantity('1/2 cup').value).toBe(0.5)
    expect(parseQuantity('1 1/2 cups').value).toBe(1.5)
    expect(parseQuantity('1-1/2 cups').value).toBe(1.5)
    expect(parseQuantity('1½ tazas').value).toBe(1.5)
    expect(parseQuantity('¾ cup').value).toBe(0.75)
    expect(parseQuantity('1.5 tbsp').value).toBe(1.5)
    expect(parseQuantity('1,5 tazas').value).toBe(1.5)
    expect(parseQuantity('2-3 cloves')).toMatchObject({ value: 2, value2: 3 })
    expect(parseQuantity('1 a 2 cucharadas')).toMatchObject({ value: 1, value2: 2 })
    expect(parseQuantity('to taste')).toBeNull()
  })
  it('writes practical fractions for each kind of measure', () => {
    expect(formatNumber(1.5)).toBe('1 1/2')
    expect(formatNumber(0.33)).toBe('1/3')
    expect(formatNumber(0.125, { table: 'spoon' })).toBe('1/8')
    expect(formatNumber(0.33, { table: 'spoon' })).not.toBe('1/3') // there is no 1/3 teaspoon
    expect(formatNumber(0.01)).toBe('1/4') // never rounds a real amount to nothing
  })
})

describe('scaling amounts', () => {
  it('halves and doubles everyday measures with readable results', () => {
    expect(amt('2 cups', 'chicken broth', 0.5)).toBe('1 cup')
    expect(amt('2 cups', 'chicken broth', 1.5)).toBe('3 cups')
    expect(amt('1/2 cup', 'Greek yogurt', 0.5)).toBe('1/4 cup')
    expect(amt('1 1/2 cups', 'shredded cheese', 0.5)).toBe('3/4 cup')
    expect(amt('1 lb', 'ground turkey', 0.5)).toBe('8 oz')
    expect(amt('1 lb', 'ground turkey', 1.5)).toBe('1 1/2 lb')
    expect(amt('16 oz', 'pasta', 0.25)).toBe('4 oz')
  })
  it('switches to a smaller measure instead of awkward fractions', () => {
    expect(amt('1/2 cup', 'Greek yogurt', 0.25)).toBe('2 tbsp')
    expect(amt('1 tbsp', 'lemon juice', 0.25)).toBe('3/4 tsp')
    expect(amt('3/4 cup', 'oats', 0.5)).toBe('1/4 cup + 2 tbsp')
    expect(amt('1.5 tbsp', 'lime juice', 0.25)).toBe('1 tsp')
    expect(amt('1/8 tsp', 'cayenne', 0.25)).toBe('a pinch')
  })
  it('keeps Spanish units in Spanish', () => {
    expect(amt('2 tazas', 'maíz pozolero', 0.5)).toBe('1 taza')
    expect(amt('2 tazas', 'maíz pozolero', 1.5)).toBe('3 tazas')
    expect(amt('1 cucharada', 'aceite de oliva', 0.5)).toBe('1 1/2 cucharaditas')
    expect(amt('1 cucharada', 'aceite de oliva', 0.25)).toBe('3/4 cucharadita')
    expect(amt('500 gramos', 'pechuga de pollo', 0.5)).toBe('250 gramos')
    expect(amt('1/8 cucharadita', 'pimienta de cayena', 0.25)).toBe('una pizca')
  })
  it('rounds metric amounts sensibly and scales a second measure in brackets', () => {
    expect(amt('500 g', 'chicken', 0.25)).toBe('125 g')
    expect(amt('250 ml', 'milk', 1.5)).toBe('375 ml')
    expect(amt('170g (6 oz)', 'salmon', 0.5)).toBe('85 g (3 oz)')
  })
  it('keeps eggs, cloves and tortillas whole (never less than one)', () => {
    expect(amt('2', 'large eggs', 0.25)).toBe('1')
    expect(amt('2', 'large eggs', 1.5)).toBe('3')
    expect(amt('3 cloves', 'garlic', 0.25)).toBe('1 clove')
    expect(amt('8', 'corn tortillas', 0.25)).toBe('2')
    expect(scaleIngredient({ amount: '2', item: 'large eggs' }, 0.5).item).toBe('large egg')
    expect(scaleIngredient({ amount: '', item: '2 eggs, beaten' }, 1.5).item).toBe('3 eggs, beaten')
  })
  it('keeps the package size and allows half a can', () => {
    expect(amt('1 (15 oz) can', 'black beans', 0.5)).toBe('1/2 (15 oz) can')
    expect(amt('1 (15 oz) can', 'black beans', 1.5)).toBe('1 1/2 (15 oz) cans')
  })
  it('scales both ends of a range and collapses equal ends', () => {
    expect(amt('2-3', 'dientes de ajo', 0.5)).toBe('1–2')
    expect(amt('2-3', 'dientes de ajo', 0.25)).toBe('1')
    expect(amt('1-2 tbsp', 'honey', 1.5)).toBe('1 1/2–3 tbsp')
  })
  it('leaves "to taste", pinches, garnishes and sprays as written', () => {
    expect(amt('to taste', 'black pepper', 3)).toBe('to taste')
    expect(amt('1 pinch', 'nutmeg', 3)).toBe('1 pinch')
    expect(amt('al gusto', 'sal', 0.5)).toBe('al gusto')
    expect(amt('un poco', 'de sal', 2)).toBe('un poco')
    expect(amt('', 'cooking spray', 2)).toBe('')
  })
})

describe('ingredients that do not scale in a straight line', () => {
  it('classifies seasonings, whole items and fixed amounts', () => {
    expect(ingredientKind({ amount: '1 tsp', item: 'ground cumin' })).toBe('seasoning')
    expect(ingredientKind({ amount: '1/2 tsp', item: 'sal' })).toBe('seasoning')
    expect(ingredientKind({ amount: '1 tsp', item: 'baking powder' })).toBe('seasoning')
    expect(ingredientKind({ amount: '1', item: 'red bell pepper' })).toBe('linear')
    expect(ingredientKind({ amount: '1', item: 'jalapeño pepper' })).toBe('linear')
    expect(ingredientKind({ amount: '1/2 cup', item: 'dried cranberries' })).toBe('linear')
    expect(ingredientKind({ amount: '2', item: 'eggs' })).toBe('whole')
    expect(ingredientKind({ amount: '1', item: 'bay leaf' })).toBe('wholeSeasoning')
    expect(ingredientKind({ amount: 'to taste', item: 'pepper' })).toBe('fixed')
  })
  it('increases seasonings gently when making more, exactly when making less', () => {
    expect(amt('1 tsp', 'ground cumin', 3)).toBe('2 1/2 tsp') // ×2.5, not ×3
    expect(amt('1 tsp', 'ground cumin', 0.5)).toBe('1/2 tsp')
    expect(amt('1', 'bay leaf', 1.5)).toBe('1')
    expect(amt('2 cups', 'broth', 3)).toBe('6 cups') // ordinary ingredients stay exact
  })
  it('keeps singular and plural in step with the number', () => {
    expect(fixPlural('cloves garlic', 1)).toBe('clove garlic')
    expect(fixPlural('egg whites', 1)).toBe('egg white')
    expect(fixPlural('egg white', 2)).toBe('egg whites')
    expect(fixPlural('white onion', 2)).toBe('white onions') // the adjective is left alone, the noun changes
    expect(fixPlural('dientes de ajo', 1)).toBe('diente de ajo')
    // Found on the iPhone test (2026-12-27): "2 sheets" phyllo at 1 serving read "1 sheets".
    expect(amt('2 sheets', 'whole wheat phyllo dough', 0.5)).toBe('1 sheet')
    expect(amt('1 sheet', 'phyllo dough', 3)).toBe('3 sheets')
    expect(amt('2 láminas', 'pasta para lasaña', 0.5)).toBe('1 lámina')
    expect(scaleIngredient({ amount: '2', item: 'medium bell peppers, diced' }, 0.5).item).toBe('medium bell pepper, diced')
  })
})

describe('scaling a whole recipe', () => {
  it('rescales ingredients and shopping list, keeps nutrition per serving', () => {
    const r = scaleRecipe(recipe4(), 2)
    expect(r.transformedRecipe.servings).toBe(2)
    const byItem = Object.fromEntries(r.transformedRecipe.ingredients.map(i => [i.item, i.amount]))
    expect(byItem['boneless chicken breast']).toBe('8 oz')
    expect(byItem['green enchilada sauce']).toBe('1 cup')
    expect(byItem['corn tortillas']).toBe('4')
    expect(byItem['black pepper']).toBe('to taste')
    expect(r.shoppingList.protein).toEqual(['8 oz boneless chicken breast'])
    expect(r.shoppingList.pantry).toEqual(['1 can black beans', 'Corn tortillas (4)', 'Salt'])
    expect(r.shoppingList.produce).toEqual(['Cilantro'])
    // Per-serving values never change with the number of servings.
    expect(r.caloriesAfter).toBe(410)
    expect(r.macros).toEqual(recipe4().macros)
    // Everything else is untouched.
    expect(r.transformedRecipe.instructions).toEqual(recipe4().transformedRecipe.instructions)
    expect(r.ingredientSwaps).toEqual(recipe4().ingredientSwaps)
    expect(r.usageId).toBe(recipe4().usageId)
  })
  it('always rescales from the original, and going back restores it exactly', () => {
    const original = recipe4()
    const there = scaleRecipe(scaleRecipe(scaleRecipe(original, 1), 6), 2)
    expect(there.transformedRecipe.ingredients).toEqual(scaleRecipe(original, 2).transformedRecipe.ingredients)
    const back = scaleRecipe(there, 4)
    expect(back.transformedRecipe.ingredients).toEqual(original.transformedRecipe.ingredients)
    expect(back.shoppingList).toEqual(original.shoppingList)
    expect(baseServingsOf(there)).toBe(4)
    expect(currentServingsOf(there)).toBe(2)
  })
  it('does not change the input object', () => {
    const original = recipe4()
    const copy = JSON.parse(JSON.stringify(original))
    scaleRecipe(original, 1)
    expect(original).toEqual(copy)
  })
  it('works with recipes saved before this feature (no servingScale), including 8-serving ones', () => {
    const old = recipe4(); old.transformedRecipe.servings = 8
    const r = scaleRecipe(old, 4)
    expect(r.transformedRecipe.ingredients[1].amount).toBe('1 cup')
    expect(r.servingScale.base).toBe(8)
    expect(scaleRecipe(r, 8).transformedRecipe.ingredients).toEqual(old.transformedRecipe.ingredients)
  })
  it('leaves recipes without a serving count alone', () => {
    const odd = recipe4(); delete odd.transformedRecipe.servings
    expect(canScale(odd)).toBe(false)
    expect(scaleRecipe(odd, 2)).toBe(odd)
  })
  it('an edited ingredient list becomes the new original after saving', () => {
    const r = scaleRecipe(recipe4(), 2)
    const edited = { ...r, transformedRecipe: { ...r.transformedRecipe, ingredients: r.transformedRecipe.ingredients.slice(0, 2) } }
    const rebased = rebaseRecipe(edited)
    expect(rebased.servingScale).toMatchObject({ base: 2, baseIngredients: edited.transformedRecipe.ingredients })
    expect(scaleRecipe(rebased, 4).transformedRecipe.ingredients[0].amount).toBe('16 oz')
    expect(scaleRecipe(rebased, 4).transformedRecipe.ingredients).toHaveLength(2)
  })
  it('gives kitchen guidance for the change', () => {
    expect(scalingNotes(recipe4())).toEqual([])
    const smaller = scalingNotes(scaleRecipe(recipe4(), 1))
    expect(smaller).toContain('servings.note.smaller')
    expect(smaller).toContain('servings.note.oven')
    expect(smaller).not.toContain('servings.note.seasoning')
    const larger = scalingNotes(scaleRecipe(recipe4(), 6))
    expect(larger).toEqual(expect.arrayContaining(['servings.note.larger', 'servings.note.seasoning']))
    const withAmountsInSteps = recipe4(); withAmountsInSteps.transformedRecipe.instructions = ['Whisk in 2 cups of broth.']
    expect(scalingNotes(scaleRecipe(withAmountsInSteps, 2))).toContain('servings.note.steps')
  })
})

describe('serving size carries through saving, sharing, copying and printing', () => {
  const two = () => scaleRecipe(recipe4(), 2)
  it('the public share copy shows the chosen servings and amounts, and never the stored originals', () => {
    const pub = sanitizePublicRecipe(two())
    expect(pub.transformedRecipe.servings).toBe(2)
    expect(pub.transformedRecipe.ingredients[0]).toEqual({ amount: '8 oz', item: 'boneless chicken breast', note: '' })
    expect(JSON.stringify(pub)).not.toMatch(/servingScale|baseIngredients/)
  })
  it('Copy Full Recipe, the recipe text and the printed recipe use the chosen servings', () => {
    const r = two()
    expect(buildCopyText(r, { lang: 'en' })).toMatch(/Servings: 2/)
    expect(buildCopyText(r, { lang: 'en' })).toMatch(/8 oz/)
    expect(buildRecipeText(r, 'en')).toMatch(/Servings: 2/)
    const html = buildPrintHtml(r, 'es')
    expect(html).toMatch(/Porciones: 2/)
    expect(html).toMatch(/8 oz/)
  })
  it('the shopping list says how many servings it is for', () => {
    expect(buildShoppingListText(two(), 'en')).toMatch(/Servings: 2/)
    expect(buildShoppingListText(two(), 'es')).toMatch(/Porciones: 2/)
    expect(buildShoppingListText(two(), 'en')).toMatch(/8 oz boneless chicken breast/)
  })
  it('a saved recipe round-trips through JSON (database) with its servings', () => {
    const { id, ...recipe_data } = two()
    const loaded = { ...JSON.parse(JSON.stringify(recipe_data)), id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' }
    expect(currentServingsOf(loaded)).toBe(2)
    expect(scaleRecipe(loaded, 4).transformedRecipe.ingredients).toEqual(recipe4().transformedRecipe.ingredients)
  })
})

describe('English and Spanish text', () => {
  it('every servings message exists in both languages', () => {
    const keys = (o) => Object.keys(o).filter(k => k.startsWith('servings.')).sort()
    expect(keys(en).length).toBeGreaterThan(10)
    expect(keys(es)).toEqual(keys(en))
    for (const k of keys(en)) expect(es[k]).not.toBe(en[k])
  })
  it('the option labels match the agreed wording', () => {
    expect([1, 2, 4, 6].map(n => en[`servings.option.${n}`])).toEqual(['Just me', 'Cooking for two', 'Family meal', 'Larger gathering'])
  })
})

describe('servings picker (large, accessible controls)', () => {
  it('renders four labelled buttons with the selected one marked', async () => {
    const { I18nProvider } = await import('../src/i18n/index.jsx')
    const { default: ServingsPicker } = await import('../src/components/shared/ServingsPicker.jsx')
    const html = renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(ServingsPicker, { value: 2, onChange: () => {} })))
    expect((html.match(/<button/g) || []).length).toBe(4)
    expect(html).toMatch(/How many servings\?/)
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="2 servings, Cooking for two"/)
    expect(html).toMatch(/aria-label="1 serving, Just me"/)
    expect(html).toMatch(/min-height:64px/)
  })
  it('offers the original size of an older recipe as an extra choice', async () => {
    const { I18nProvider } = await import('../src/i18n/index.jsx')
    const { default: ServingsPicker } = await import('../src/components/shared/ServingsPicker.jsx')
    const html = renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(ServingsPicker, { value: 8, extraOption: 8, onChange: () => {} })))
    expect((html.match(/<button/g) || []).length).toBe(5)
    expect(html).toMatch(/As written/)
  })
})

describe('/api/transform asks for the chosen servings (mocked model)', () => {
  let create
  beforeEach(() => {
    vi.resetModules()
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    create = vi.fn()
    vi.doMock('../api/_lib/usage.js', openGate)
    vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
  })
  const out = { transformedRecipe: { name: 'Lighter Chili', servings: 2, ingredients: [{ amount: '8 oz', item: 'lean ground turkey', note: '' }], instructions: ['Brown the turkey.'] }, ingredientSwaps: [], whyTheseSwaps: 'Consult your doctor.' }
  const run = async (body) => {
    create.mockResolvedValue({ content: [{ text: JSON.stringify(out) }] })
    const { default: handler } = await import('../api/transform.js')
    const res = { headers: {}, setHeader() {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
    await handler({ method: 'POST', headers: {}, body }, res)
    return res
  }
  const base = { recipe: 'chili', diets: ['High Protein'], dietaryPreferences: {} }

  it('puts the servings in the single model request and echoes them', async () => {
    const res = await run({ ...base, servings: 2 })
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0][0].messages[0].content).toMatch(/exactly 2 servings/)
    expect(create.mock.calls[0][0].system).toMatch(/SERVINGS AND AMOUNTS/)
    expect(res.body.requestedServings).toBe(2)
  })
  it('one serving reads naturally', async () => {
    await run({ ...base, servings: 1 })
    expect(create.mock.calls[0][0].messages[0].content).toMatch(/exactly 1 serving and/)
  })
  it('older apps (no servings) and bad values change nothing in the request', async () => {
    for (const servings of [undefined, 0, 99, 'lots']) {
      create.mockClear()
      const res = await run({ ...base, ...(servings === undefined ? {} : { servings }) })
      expect(create.mock.calls[0][0].messages[0].content).not.toMatch(/Servings:/)
      expect(res.body.requestedServings).toBeUndefined()
    }
  })
})

describe('owner allowance survives an email change (account recovery)', () => {
  const kim = 'dda9b514-a5da-4349-ae1f-bddee9e47ecd'
  it('is keyed by user id, so the new email keeps it', () => {
    expect(monthlyLimitFor('family', { id: kim, email: 'shopbutiful@gmail.com' })).toBe(250)
    expect(monthlyLimitFor('free', { id: kim })).toBe(250)
  })
  it('still recognises the old email, and everyone else gets their plan', () => {
    expect(monthlyLimitFor('free', { email: 'KIM@butiful.info' })).toBe(250)
    expect(monthlyLimitFor('free', 'kim@butiful.info')).toBe(250)
    expect(monthlyLimitFor('free', { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', email: 'shopbutiful@gmail.com' })).toBe(PLAN_LIMITS.free)
    expect(monthlyLimitFor('wellness', {})).toBe(20)
    expect(monthlyLimitFor('family', {})).toBe(150)
    expect(monthlyLimitFor(undefined, {})).toBe(3)
  })
  it('plan allowances match the 2027 pricing (Free 3, Membership 20, existing Premium 150)', () => {
    expect(PLAN_LIMITS).toEqual({ free: 3, wellness: 20, family: 150 })
  })
  it('the server enforces the same table', async () => {
    vi.resetModules()
    const usage = await vi.importActual('../api/_lib/usage.js')
    expect(usage.PLAN_LIMITS).toEqual(PLAN_LIMITS)
    expect(usage.monthlyLimitFor('free', { id: kim, email: 'shopbutiful@gmail.com' })).toBe(250)
  })
})
