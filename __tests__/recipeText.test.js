import { describe, it, expect } from 'vitest'
import { buildShareText, buildRecipeText, buildPrintHtml, restrictionsNotice, dietLabel } from '../src/recipeText.js'
import { MESSAGES } from '../src/i18n/index.jsx'
import { HEALTH_DISCLAIMER, NUTRITION_METHODOLOGY } from '../src/healthDisclaimer.js'
import { HEALTH_SOURCES, SOURCE_TOPICS } from '../src/data/healthSources.js'

const result = {
  originalName: 'Mac & Cheese',
  transformedRecipe: {
    name: 'Lighter Mac <3',
    servings: 4, prepTime: '10 min', cookTime: '20 min',
    ingredients: [{ amount: '1 cup', item: 'pasta', note: 'whole wheat' }],
    instructions: ['Boil pasta.'],
  },
  ingredientSwaps: [{ original: 'cream', swapped: 'milk', reason: 'lighter' }],
  caloriesBefore: 800, caloriesAfter: 500,
  macros: { before: { protein: 10, carbs: 80, fat: 40, fiber: 2 }, after: { protein: 20, carbs: 60, fat: 15, fiber: 8 } },
  diets: ['GLP-1 Friendly', 'Keto'],
  appliedRestrictions: ['noPeanuts', 'glutenFree'],
}

describe('recipeText', () => {
  it('English share text is unchanged', () => {
    expect(buildShareText(result, 'en')).toBe('🌿 Old2New Recipe Transformation\n\nLighter Mac <3\n500 calories · GLP-1 Friendly, Keto\n\nTransformed with Old2New\n⚠️ Not medical advice. Consult your doctor.')
  })
  it('Spanish share text uses Spanish labels and diet names', () => {
    const t = buildShareText(result, 'es')
    expect(t).toContain('500 calorías · Apto para GLP-1, Keto')
    expect(t).toContain('Transformación de receta con Old2New')
    expect(t).toContain('Consulta a tu médico')
  })
  it('recipe text: labels follow UI language, body stays as-is', () => {
    const en = buildRecipeText(result, 'en')
    const es = buildRecipeText(result, 'es')
    expect(en).toContain('INGREDIENTS')
    expect(es).toContain('INGREDIENTES')
    expect(es).toContain('INSTRUCCIONES')
    expect(es).toContain('1 cup pasta (whole wheat)')
    expect(es).toContain('Boil pasta.')
    expect(es).toContain('Porciones: 4')
    expect(en).toContain('Servings: 4')
  })
  it('print html is escaped, titled and localized', () => {
    const es = buildPrintHtml(result, 'es')
    expect(es).toContain('<html lang="es">')
    expect(es).toContain('<title>Lighter Mac &lt;3 — Old2New</title>')
    expect(es).toContain('<h2>Ingredientes</h2>')
    expect(buildPrintHtml(result, 'en')).toContain('<h2>Ingredients</h2>')
  })
  it('restrictions notice appears in both languages, never promises allergen-free', () => {
    const en = restrictionsNotice('en', result.appliedRestrictions)
    expect(en.avoid).toBe('Built to avoid: peanuts, gluten.')
    expect(en.check).toMatch(/not guaranteed allergen-free/)
    const es = restrictionsNotice('es', result.appliedRestrictions)
    expect(es.avoid).toBe('Diseñada para evitar: cacahuates, gluten.')
    expect(es.check).toMatch(/no está garantizada como libre de alérgenos/)
    expect(restrictionsNotice('en', undefined)).toBeNull()
    expect(restrictionsNotice('en', [])).toBeNull()
    expect(buildRecipeText({ ...result, appliedRestrictions: undefined }, 'en')).not.toContain('Built to avoid')
  })
  it('unknown diets pass through', () => {
    expect(dietLabel('es', 'Paleo')).toBe('Paleo')
  })
})

describe('catalog stays in sync with source constants', () => {
  it('English disclaimer, methodology, topics and subjects equal the constants', () => {
    expect(MESSAGES.en['results.healthDisclaimer']).toBe(HEALTH_DISCLAIMER)
    NUTRITION_METHODOLOGY.forEach((l, i) => expect(MESSAGES.en[`results.methodology.${i + 1}`]).toBe(l))
    for (const [k, v] of Object.entries(SOURCE_TOPICS)) expect(MESSAGES.en[`results.topic.${k}`]).toBe(v)
    for (const s of HEALTH_SOURCES) expect(MESSAGES.en[`results.source.${s.id}.subject`]).toBe(s.subject)
  })
})
