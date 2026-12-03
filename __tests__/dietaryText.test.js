// Free-text dietary needs in English or Spanish -> enforced restrictions + goals.
// Anthropic is mocked; nothing here calls a paid service.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { openGate } from './helpers/usageFakes.js'
import { parseDietaryText, restrictionFlags } from '../api/_lib/dietaryText.js'
import { checkConsistency, buildDietaryRestrictionLines } from '../api/recipeConsistency.js'
import { findClaimViolations } from '../api/_lib/claimGuard.js'

describe('parseDietaryText', () => {
  it('Spanish: allergy -> restriction, "más fibra" -> goal', () => {
    expect(parseDietaryText('Tengo alergia al cacahuate y quiero una receta con más fibra.'))
      .toEqual({ restrictions: ['noPeanuts'], goals: ['moreFiber'] })
  })
  it('regional terms: maní, cacahuate, cacahuete all mean peanut', () => {
    for (const w of ['maní', 'mani', 'cacahuate', 'cacahuetes']) {
      expect(parseDietaryText(`Soy alérgico al ${w}`).restrictions, w).toEqual(['noPeanuts'])
    }
  })
  it('English works the same', () => {
    expect(parseDietaryText("I'm allergic to peanuts and shrimp and want more fiber"))
      .toEqual({ restrictions: ['noPeanuts', 'noShellfish'], goals: ['moreFiber'] })
  })
  it('a dish name alone is NOT an allergy', () => {
    expect(parseDietaryText('peanut butter cookies').restrictions).toEqual([])
    expect(parseDietaryText('pisole').restrictions).toEqual([])
  })
  it('Spanish "soy" (I am) is not soy; English "allergic to soy" is', () => {
    expect(parseDietaryText('Soy alérgica al maní').restrictions).toEqual(['noPeanuts'])
    expect(parseDietaryText('allergic to soy').restrictions).toEqual(['noSoy'])
  })
  it('sin gluten / without dairy are restrictions', () => {
    expect(parseDietaryText('sin gluten y sin lácteos').restrictions.sort()).toEqual(['dairyFree', 'glutenFree'])
  })
})

describe('restrictions are enforced deterministically in Spanish', () => {
  const rec = (items, steps = [], shop = {}) => ({ transformedRecipe: { ingredients: items.map(item => ({ amount: '1', item })), instructions: steps }, shoppingList: shop })
  const prefs = restrictionFlags(['noPeanuts'])
  it('peanut in ingredients, instructions or shopping list is caught (maní / cacahuate)', () => {
    expect(checkConsistency(rec(['pozole', 'cacahuates tostados']), prefs).length).toBeGreaterThan(0)
    expect(checkConsistency(rec(['pozole'], ['Agrega mantequilla de maní.']), prefs).length).toBeGreaterThan(0)
    expect(checkConsistency(rec(['pozole'], [], { pantry: ['Maní'] }), prefs).length).toBeGreaterThan(0)
  })
  it('a clean pozole passes', () => {
    expect(checkConsistency(rec(['maíz pozolero', 'pollo', 'rábano']), prefs)).toEqual([])
  })
  it('restriction line is sent to the model', () => {
    expect(buildDietaryRestrictionLines(prefs).join(' ')).toMatch(/peanut/i)
  })
})

describe('never promise allergen-free', () => {
  it('flags English and Spanish allergen-free promises', () => {
    expect(findClaimViolations('This recipe is 100% allergen-free.').length).toBeGreaterThan(0)
    expect(findClaimViolations('Receta libre de alérgenos.').length).toBeGreaterThan(0)
    expect(findClaimViolations('Check labels for hidden allergens.')).toEqual([])
  })
})

describe('/api/transform with the Spanish allergy sentence', () => {
  let create
  beforeEach(() => {
    vi.resetModules()
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    create = vi.fn()
    vi.doMock('../api/_lib/usage.js', openGate); vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
  })
  const body = { recipe: 'pisole', diets: ['GLP-1 Friendly'], dietaryPreferences: {}, healthGoal: 'Tengo alergia al cacahuate y quiero una receta con más fibra.', language: 'es' }
  const good = { transformedRecipe: { name: 'Pozole', servings: 4, ingredients: [{ amount: '2 tazas', item: 'maíz pozolero', note: '' }], instructions: ['Cuece.'] }, ingredientSwaps: [], whyTheseSwaps: 'Consulta a tu médico.', shoppingList: { pantry: ['maíz pozolero'] } }
  const run = async (first, second) => {
    create.mockResolvedValueOnce({ content: [{ text: JSON.stringify(first) }] })
    if (second) create.mockResolvedValueOnce({ content: [{ text: JSON.stringify(second) }] })
    const { default: handler } = await import('../api/transform.js')
    const res = { setHeader() {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
    await handler({ method: 'POST', headers: {}, body }, res)
    return res
  }
  it('request carries restriction + goal + language; result reports applied restrictions', async () => {
    const res = await run(good)
    const msg = create.mock.calls[0][0].messages[0].content
    expect(msg).toMatch(/peanut/i)               // restriction line
    expect(msg).toMatch(/moreFiber/)             // goal
    expect(msg).toMatch(/Spanish/)               // language
    expect(msg).toContain('pisole')              // dish text preserved verbatim
    expect(create.mock.calls[0][0].model).toBe('claude-sonnet-4-6')
    expect(res.body.appliedRestrictions).toContain('noPeanuts')
    expect(res.body.detectedGoals).toEqual(['moreFiber'])
    expect(res.body.language).toBe('es')
  })
  it('a peanut slipping into the recipe triggers the repair step; unresolved -> error, never returned', async () => {
    const bad = { ...good, transformedRecipe: { ...good.transformedRecipe, ingredients: [{ amount: '1 cucharada', item: 'cacahuates molidos' }] } }
    const stillBad = { ingredients: [{ amount: '1', item: 'maní' }], instructions: ['x'], shoppingList: {} }
    const res = await run(bad, stillBad)
    expect(create).toHaveBeenCalledTimes(2)
    expect(res.code).toBe(500)
    expect(JSON.stringify(res.body)).not.toMatch(/cacahuate|maní/)
  })
})
