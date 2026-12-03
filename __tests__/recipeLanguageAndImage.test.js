// Recipe language (English / Español) + image-only retry. All external calls
// (Anthropic, OpenAI, Supabase, fetch) are mocked — no paid generation runs here.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { openGate } from './helpers/usageFakes.js'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { checkConsistency } from '../api/recipeConsistency.js'
import { normalizeLanguage, languageInstruction } from '../api/_lib/language.js'
import { findClaimViolations } from '../api/_lib/claimGuard.js'
import { fetchRecipeImage } from '../src/recipeImage.js'
import { loadRecipeLanguage, saveRecipeLanguage } from '../src/recipeLanguage.js'

const recipe = (ingredients, instructions = []) => ({
  transformedRecipe: { ingredients: ingredients.map(item => ({ amount: '1 taza', item })), instructions },
  shoppingList: {},
})

describe('language helper', () => {
  it('defaults to English and rejects unknown values', () => {
    expect(normalizeLanguage(undefined)).toBe('en')
    expect(normalizeLanguage('fr')).toBe('en')
    expect(normalizeLanguage('es')).toBe('es')
    expect(languageInstruction('en')).toBe('')
    expect(languageInstruction('es')).toMatch(/Spanish/)
  })
})

describe('Spanish dietary checks', () => {
  it('a dairy-free substitute does NOT hide real dairy in the same recipe', () => {
    const r = recipe(['leche de coco', 'queso vegano', 'mantequilla'], ['Agrega la leche de coco y el queso vegano.'])
    const v = checkConsistency(r, { dairyFree: true })
    expect(v.some(x => x.term === 'mantequilla')).toBe(true)
    expect(v.some(x => x.term === 'queso')).toBe(false)
  })
  it('real cheese is still caught when a vegan cheese also appears', () => {
    const v = checkConsistency(recipe(['queso vegano', 'queso parmesano']), { dairyFree: true })
    expect(v.some(x => x.term === 'parmesano')).toBe(true)
  })
  it('same dairy word used both ways: plain "queso" remains a violation', () => {
    const v = checkConsistency(recipe(['queso vegano', 'queso']), { dairyFree: true })
    expect(v.some(x => x.term === 'queso')).toBe(true)
  })
  it('passes a fully dairy-free Spanish recipe', () => {
    const v = checkConsistency(recipe(['leche de almendras', 'yogur de coco', 'aceite de oliva']), { dairyFree: true })
    expect(v.filter(x => x.restriction === 'dairyFree')).toHaveLength(0)
  })
  it('catches Spanish nuts incl. accented endings, and "sin nueces" is not a violation', () => {
    expect(checkConsistency(recipe(['maní tostado']), { noNuts: true }).some(x => x.term === 'maní')).toBe(true)
    expect(checkConsistency(recipe(['pasta sin nueces']), { noNuts: true })).toHaveLength(0)
  })
  it('English behaviour is unchanged', () => {
    expect(checkConsistency(recipe(['butternut squash']), { dairyFree: true })).toHaveLength(0)
    expect(checkConsistency(recipe(['vegan butter', 'butter']), { dairyFree: true }).some(x => x.term === 'butter')).toBe(true)
  })
  it('Spanish medical claims are flagged', () => {
    expect(findClaimViolations('Esta receta controla el azúcar en la sangre.').length).toBeGreaterThan(0)
    expect(findClaimViolations('Una cena ligera con espagueti y verduras.')).toHaveLength(0)
  })
})

describe('/api/transform language pass-through', () => {
  let create
  beforeEach(() => {
    vi.resetModules()
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    create = vi.fn()
    vi.doMock('../api/_lib/usage.js', openGate); vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
  })
  const run = async (body, text) => {
    create.mockResolvedValue({ content: [{ text: JSON.stringify(text) }] })
    const { default: handler } = await import('../api/transform.js')
    const res = { headers: {}, setHeader() {}, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
    await handler({ method: 'POST', headers: {}, body }, res)
    return res
  }
  const base = { recipe: 'spaghetti', diets: ['Mediterranean'], dietaryPreferences: {} }
  const es = { transformedRecipe: { name: 'Espagueti Mediterráneo', servings: 2, ingredients: [{ amount: '2 tazas', item: 'espagueti integral', note: '' }], instructions: ['Hierve el agua.'] }, ingredientSwaps: [], whyTheseSwaps: 'Consulta a tu médico.' }

  it('Español: instruction reaches the SAME single request, model unchanged, language echoed', async () => {
    const res = await run({ ...base, language: 'es' }, es)
    expect(create).toHaveBeenCalledTimes(1)
    const args = create.mock.calls[0][0]
    expect(args.model).toBe('claude-sonnet-4-6')
    expect(args.messages[0].content).toMatch(/Spanish/)
    expect(res.body.language).toBe('es')
    expect(res.body.transformedRecipe.name).toBe('Espagueti Mediterráneo')
  })
  it('English: no language instruction, language en', async () => {
    const res = await run(base, { ...es, transformedRecipe: { ...es.transformedRecipe, name: 'Whole-Wheat Spaghetti' } })
    expect(create.mock.calls[0][0].messages[0].content).not.toMatch(/Spanish/)
    expect(res.body.language).toBe('en')
  })
})

describe('image model + response handling (mocked OpenAI/Supabase)', () => {
  it('uses gpt-image-2.6-flare and reads b64_json', async () => {
    vi.resetModules()
    process.env.OPENAI_API_KEY = 'sk-test'; process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'
    const generate = vi.fn().mockResolvedValue({ data: [{ b64_json: Buffer.from('png').toString('base64') }] })
    vi.doMock('openai', () => ({ default: class { constructor() { this.images = { generate } } } }))
    vi.doMock('@supabase/supabase-js', () => ({ createClient: () => ({ storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: 'https://img/x.png' } }) }) } }) }))
    const { generateFoodImage } = await import('../api/_lib/generateFoodImage.js')
    const out = await generateFoodImage('a plate of spaghetti')
    expect(generate.mock.calls[0][0]).toMatchObject({ model: 'gpt-image-2.6-flare', n: 1, size: '1024x1024', quality: 'medium' })
    expect(out).toMatchObject({ imageUrl: 'https://img/x.png', imageModel: 'gpt-image-2.6-flare' })
  })
})

describe('fetchRecipeImage (client image-only request)', () => {
  const ok = (body) => vi.fn().mockResolvedValue({ ok: true, json: async () => body })
  it('success returns the image fields and sends only imagePrompt', async () => {
    const f = ok({ imageUrl: 'https://img/a.png' })
    const img = await fetchRecipeImage('/api/generate-image', 'spaghetti', { fetchImpl: f })
    expect(img.imageUrl).toBe('https://img/a.png')
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ imagePrompt: 'spaghetti' })
  })
  it('HTTP 400/500 rejects', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    await expect(fetchRecipeImage('/x', 'p', { fetchImpl: f })).rejects.toThrow(/400/)
  })
  it('missing imageUrl rejects', async () => {
    await expect(fetchRecipeImage('/x', 'p', { fetchImpl: ok({}) })).rejects.toThrow()
  })
  it('hung request is aborted at the timeout', async () => {
    const f = vi.fn((_u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))))
    await expect(fetchRecipeImage('/x', 'p', { fetchImpl: f, timeoutMs: 20 })).rejects.toThrow(/aborted/)
  })
})

describe('language preference storage', () => {
  const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v } } }
  it('defaults to English, remembers Español', () => {
    const s = mem()
    expect(loadRecipeLanguage(s)).toBe('en')
    saveRecipeLanguage('es', s)
    expect(loadRecipeLanguage(s)).toBe('es')
  })
  it('survives unavailable storage', () => {
    const broken = { getItem() { throw new Error('x') }, setItem() { throw new Error('x') } }
    expect(loadRecipeLanguage(broken)).toBe('en')
    expect(saveRecipeLanguage('es', broken)).toBe('es')
  })
})

describe('screens', () => {
  const props = { recipeInput: 'spaghetti', onRecipeChange() {}, selectedDiets: ['Mediterranean'], onDietToggle() {}, onTransform() {}, isLoading: false, error: '', savedRecipes: [], onViewSaved() {}, plan: 'free', swapUsage: { count: 0 }, onUpgrade() {}, dietaryPreferences: {}, healthGoal: '', onHealthGoalChange() {}, onViewReferences() {} }
  it('Home shows the shared English / Español switcher (old dropdown removed)', async () => {
    const { default: Home } = await import('../src/components/HomeScreen.jsx')
    const html = renderToStaticMarkup(React.createElement(Home, props))
    expect(html).toContain('Español'); expect(html).toContain('English')
    expect(html).toContain('data-testid="lang-es"')
    expect(html).not.toContain('data-testid="recipe-language"')
  })
  const result = { id: 1, imagePrompt: 'plate', language: 'es', transformedRecipe: { name: 'Espagueti', ingredients: [{ amount: '1', item: 'pasta' }], instructions: ['Cocina.'] }, caloriesBefore: 500, caloriesAfter: 400, macros: { before: {}, after: {} }, diets: [] }
  const render = (status) => import('../src/components/ResultsScreen.jsx').then(({ default: R }) =>
    renderToStaticMarkup(React.createElement(R, { result, imageStatus: status, savedRecipes: [], onRetryImage() {} })))
  it('failed image: recipe stays, spinner replaced by Retry image', async () => {
    const html = await render('failed')
    expect(html).toContain('Retry image'); expect(html).toContain('Espagueti'); expect(html).not.toContain('loading-dots')
  })
  it('loading image shows spinner, no retry; recipe is visible either way', async () => {
    const html = await render('loading')
    expect(html).toContain('loading-dots'); expect(html).not.toContain('Retry image'); expect(html).toContain('Espagueti')
  })
})
