// Public recipe data: what may leave an account, and how one recipe is loaded.
import { describe, it, expect, vi } from 'vitest'
import { sanitizePublicRecipe, publicDescription, loadPublicRecipe, isShareId, publicRecipeUrl } from '../src/publicRecipe.js'
import { buildCopyText } from '../src/recipeText.js'
import { poisonRecipe, expectNoSecrets, IMAGE } from './helpers/poisonRecipe.js'

const ID = '47ec82d0-47a6-47b2-8097-75eb52af907a'

describe('sanitizePublicRecipe', () => {
  it('keeps the recipe a reader needs', () => {
    const r = sanitizePublicRecipe(poisonRecipe())
    expect(r.transformedRecipe).toEqual({
      name: 'High Protein Brazilian Cheese Bread', servings: 12, prepTime: '15 mins', cookTime: '25 mins',
      ingredients: [{ amount: '2 cups', item: 'tapioca flour', note: '' }, { amount: '1 cup', item: 'cottage cheese', note: 'swap for half the cheese' }],
      instructions: ['Heat oven to 400°F.', 'Mix and bake.'],
    })
    expect(r.ingredientSwaps).toEqual([{ original: 'butter', swapped: 'olive oil', reason: 'less saturated fat' }])
    expect(r.caloriesBefore).toBe(320)
    expect(r.caloriesAfter).toBe(148)
    expect(r.macros.after).toEqual({ protein: 12, carbs: 18, fat: 6, fiber: 3 })
    expect(r.diets).toEqual(['High Protein', 'Diabetic Friendly'])
    expect(r.imageUrl).toBe(IMAGE)
    expect(r.language).toBe('en')
  })

  it('returns exactly the allowed keys, at every level — nothing private, nested or unknown', () => {
    const r = sanitizePublicRecipe(poisonRecipe())
    expect(Object.keys(r).sort()).toEqual(['caloriesAfter', 'caloriesBefore', 'diets', 'imageUrl', 'ingredientSwaps', 'language', 'macros', 'transformedRecipe'])
    expect(Object.keys(r.transformedRecipe).sort()).toEqual(['cookTime', 'ingredients', 'instructions', 'name', 'prepTime', 'servings'])
    expectNoSecrets(r)
  })

  it('drops images that are not this project\'s public recipe photos', () => {
    for (const bad of ['https://evil.example/x.png', 'http://hjtwpyauadgfhdurbmdr.supabase.co/storage/v1/object/public/recipe-images/a.png',
      'https://hjtwpyauadgfhdurbmdr.supabase.co/storage/v1/object/sign/recipe-images/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAA']) {
      expect(sanitizePublicRecipe(poisonRecipe({ imageUrl: bad })).imageUrl).toBeNull()
    }
  })

  it('does not invent nutrition: missing values stay missing', () => {
    const r = sanitizePublicRecipe(poisonRecipe({ macros: undefined, caloriesAfter: undefined, caloriesBefore: 'lots' }))
    expect(r.macros).toBeNull()
    expect(r.caloriesAfter).toBeNull()
    expect(r.caloriesBefore).toBeNull()
  })

  it('caps sizes and strips control characters', () => {
    const r = sanitizePublicRecipe(poisonRecipe({ transformedRecipe: { name: 'A\u0000B'.padEnd(500, 'x'), ingredients: Array(200).fill({ item: 'egg' }), instructions: ['x'.repeat(5000)] } }))
    expect(r.transformedRecipe.name.startsWith('AB')).toBe(true)
    expect(r.transformedRecipe.name.length).toBe(160)
    expect(r.transformedRecipe.ingredients).toHaveLength(80)
    expect(r.transformedRecipe.instructions[0]).toHaveLength(1500)
  })

  it('rejects things that are not recipes', () => {
    expect(sanitizePublicRecipe(null)).toBeNull()
    expect(sanitizePublicRecipe('x')).toBeNull()
    expect(sanitizePublicRecipe({ foo: 1 })).toBeNull()
  })

  it('description for previews has calories and recipe style, no private data', () => {
    const d = publicDescription(sanitizePublicRecipe(poisonRecipe()))
    expect(d).toBe('148 cal per serving · High Protein, Diabetic Friendly · Healthier recipe on Old2New')
    expect(publicDescription(sanitizePublicRecipe(poisonRecipe({ language: 'es' })))).toMatch(/cal por porción/)
  })
})

describe('loadPublicRecipe', () => {
  const env = { url: 'https://proj.supabase.co', key: 'service' }
  const ok = (rows) => ({ ok: true, json: async () => rows })

  it('reads an active share link first, filtered to non-revoked, and sanitizes it', async () => {
    const fetchImpl = vi.fn(async () => ok([{ recipe: poisonRecipe() }]))
    const r = await loadPublicRecipe(ID, { ...env, fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(fetchImpl.mock.calls[0][0]).toBe(`https://proj.supabase.co/rest/v1/recipe_shares?select=recipe&id=eq.${ID}&revoked_at=is.null&limit=1`)
    expect(r.transformedRecipe.name).toBe('High Protein Brazilian Cheese Bread')
    expectNoSecrets(r)
  })

  it('falls back to links made by earlier app versions, only when is_shared is true', async () => {
    const fetchImpl = vi.fn(async (u) => u.includes('recipe_shares') ? ok([]) : ok([{ recipe_data: poisonRecipe() }]))
    const r = await loadPublicRecipe(ID, { ...env, fetchImpl })
    expect(fetchImpl.mock.calls[1][0]).toBe(`https://proj.supabase.co/rest/v1/saved_recipes?select=recipe_data&id=eq.${ID}&is_shared=eq.true&limit=1`)
    expectNoSecrets(r)
  })

  it('works before migration 009 is installed (share table missing → legacy lookup)', async () => {
    const fetchImpl = vi.fn(async (u) => u.includes('recipe_shares') ? { ok: false, status: 404, json: async () => ({}) } : ok([{ recipe_data: poisonRecipe() }]))
    expect((await loadPublicRecipe(ID, { ...env, fetchImpl })).caloriesAfter).toBe(148)
  })

  it('private, stopped or unknown links: null', async () => {
    expect(await loadPublicRecipe(ID, { ...env, fetchImpl: async () => ok([]) })).toBeNull()
  })

  it('never queries for malformed ids (no filter injection) and never throws', async () => {
    const fetchImpl = vi.fn()
    for (const bad of ['', 'abc', `${ID}&is_shared=eq.false`, `${ID},id.neq.x`, '*', null]) {
      expect(await loadPublicRecipe(bad, { ...env, fetchImpl })).toBeNull()
    }
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(await loadPublicRecipe(ID, { ...env, fetchImpl: async () => { throw new Error('network') } })).toBeNull()
  })

  it('helpers', () => {
    expect(isShareId(ID)).toBe(true)
    expect(isShareId(ID.toUpperCase())).toBe(true)
    expect(isShareId('1789')).toBe(false)
    expect(publicRecipeUrl(ID)).toBe(`https://old2new.app/recipe/${ID}`)
  })
})

describe('Copy Full Recipe text', () => {
  it('has the whole recipe, nutrition, swaps, link and attribution', () => {
    const text = buildCopyText(poisonRecipe(), { url: `https://old2new.app/recipe/${ID}` })
    expect(text).toContain('🌿 High Protein Brazilian Cheese Bread')
    expect(text).toContain('Servings: 12 · Prep: 15 mins · Cook: 25 mins')
    expect(text).toContain('• 2 cups tapioca flour')
    expect(text).toContain('• 1 cup cottage cheese (swap for half the cheese)')
    expect(text).toContain('1. Heat oven to 400°F.')
    expect(text).toContain('• butter → olive oil (less saturated fat)')
    expect(text).toContain('148 calories · Protein 12 g · Carbs 18 g · Fat 6 g · Fiber 3 g')
    expect(text).toContain('Nutrition values are estimates. Not medical advice.')
    expect(text).toContain(`Full recipe: https://old2new.app/recipe/${ID}`)
    expect(text).toContain('Made with Old2New Healthy Recipes · Same comfort. Made new. · old2new.app')
  })

  it('never includes the customer\'s private details, even copied from their own results screen', () => {
    expectNoSecrets(buildCopyText(poisonRecipe(), { url: '' }))
  })

  it('no link line when the recipe is not shared; no nutrition section when there is none', () => {
    const text = buildCopyText(poisonRecipe({ macros: null, caloriesAfter: null }), {})
    expect(text).not.toMatch(/Full recipe:/)
    expect(text).not.toMatch(/NUTRITION/)
  })

  it('a Spanish recipe copies with Spanish labels', () => {
    const text = buildCopyText(poisonRecipe({ language: 'es' }), { url: 'u' })
    expect(text).toContain('INGREDIENTES')
    expect(text).toContain('Receta completa: u')
    expect(text).toContain('Hecho con Old2New Healthy Recipes')
  })
})
