// /api/scan-recipe (1.2.0): recipe-card photos → text for the customer to
// check. Driven through the real handler with the model and Supabase faked;
// nothing reaches a network and nothing is billed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSupabase, mockRes } from './helpers/usageFakes.js'

const ENV = { ...process.env }
const FREE = { id: '11111111-1111-4111-8111-111111111111', email: 'free@example.com' }
const month = new Date().toISOString().slice(0, 7)
const JPEG_B64 = Buffer.from('fake-jpeg-bytes').toString('base64')
const reply = (obj) => ({ content: [{ text: JSON.stringify(obj) }], usage: { input_tokens: 1700, output_tokens: 320 } })

let db, create, logs
const call = async ({ token = 'tok-free', body } = {}) => {
  const handler = (await import('../api/scan-recipe.js')).default
  const res = mockRes()
  await handler({ method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': '203.0.113.9' }, body }, res)
  return res
}
const photos = (n = 1, over = {}) => ({ images: Array.from({ length: n }, () => ({ mediaType: 'image/jpeg', data: JPEG_B64, ...over })) })

beforeEach(() => {
  vi.resetModules()
  process.env = { ...ENV, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-test', ANTHROPIC_API_KEY: 'sk-ant-test' }
  db = fakeSupabase({ users: { 'tok-free': FREE }, profiles: { [FREE.id]: { plan: 'free', swaps_used: 0, swaps_month: month } } })
  create = vi.fn(async () => reply({ isRecipe: true, title: "Mom's Pound Cake", text: "Mom's Pound Cake\nIngredients:\n- 2 c. flour\n- 1 [?] sugar\nInstructions:\n1. Bake at 350.", uncertain: 1 }))
  logs = []
  vi.doMock('@supabase/supabase-js', () => ({ createClient: () => db.client }))
  vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation((...a) => logs.push(a.join(' ')))
})
afterEach(() => { process.env = ENV; vi.restoreAllMocks() })

describe('/api/scan-recipe', () => {
  it('reads a card and returns the text for review, without using a Recipe Upgrade', async () => {
    const res = await call({ body: photos(1) })
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ isRecipe: true, title: "Mom's Pound Cake", uncertain: 1 })
    expect(res.body.text).toContain('[?]')
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)           // allowance untouched
    const sent = create.mock.calls[0][0]
    expect(sent.model).toBe('claude-sonnet-4-6')
    expect(sent.messages[0].content.filter(c => c.type === 'image')).toHaveLength(1)
    expect(sent.system).toMatch(/Do NOT add, remove, improve/)
  })

  it('a Spanish card gets Spanish section headings, the cook\'s words untouched', async () => {
    const { localizeHeadings, readRecipeCard } = await import('../api/scan-recipe.js')
    const es = 'Arroz con Leche de Mamá\n\nIngredients:\n- 1 taza de arroz\n\nInstructions:\n1. Hervir el arroz.'
    expect(localizeHeadings(es, 'es')).toBe('Arroz con Leche de Mamá\n\nIngredientes:\n- 1 taza de arroz\n\nInstrucciones:\n1. Hervir el arroz.')
    expect(localizeHeadings(es, 'en')).toBe(es)
    expect(localizeHeadings('Ingredientes:\n- 1 taza', 'es')).toBe('Ingredientes:\n- 1 taza')
    // A line that merely contains the word is never rewritten.
    expect(localizeHeadings('Mix the dry Ingredients: then bake', 'es')).toBe('Mix the dry Ingredients: then bake')
    const client = { messages: { create: async () => reply({ isRecipe: true, language: 'es', title: 'Arroz', text: es, uncertain: 0 }) } }
    const r = await readRecipeCard({ images: [{ mediaType: 'image/jpeg', data: JPEG_B64 }], client })
    expect(r.text).toContain('Ingredientes:')
    expect(r.text).toContain('Instrucciones:')
    expect(r.text).not.toMatch(/Ingredients:|Instructions:/)
  })

  it('front and back of one card go in one request, in order', async () => {
    await call({ body: photos(2) })
    const content = create.mock.calls[0][0].messages[0].content
    expect(content.filter(c => c.type === 'image')).toHaveLength(2)
    expect(content.at(-1).text).toMatch(/front and back/)
  })

  it('never logs the photo or the recipe text', async () => {
    await call({ body: photos(1) })
    const all = logs.join('\n')
    expect(all).not.toContain(JPEG_B64)
    expect(all).not.toContain('Pound Cake')
    expect(all).toMatch(/\[scan\] done/)
  })

  it('requires a signed-in account', async () => {
    const res = await call({ token: null, body: photos(1) })
    expect([401, 403]).toContain(res.statusCode)
    expect(create).not.toHaveBeenCalled()
  })

  it('refuses bad input before calling the model', async () => {
    for (const body of [{}, { images: [] }, photos(3), photos(1, { mediaType: 'image/gif' }), photos(1, { data: 'not base64!!' })]) {
      const res = await call({ body })
      expect(res.statusCode).toBe(400)
    }
    const huge = { images: [{ mediaType: 'image/jpeg', data: 'A'.repeat(3_500_000) }] }
    expect((await call({ body: huge })).body.code).toBe('too_large')
    expect(create).not.toHaveBeenCalled()
  })

  it('a photo that is not a recipe says so', async () => {
    create.mockResolvedValueOnce(reply({ isRecipe: false, title: '', text: '', uncertain: 0 }))
    const res = await call({ body: photos(1) })
    expect(res.body).toMatchObject({ isRecipe: false, text: '' })
  })

  it('a model failure returns a friendly error and releases the reservation', async () => {
    create.mockRejectedValueOnce(Object.assign(new Error('overloaded'), { status: 529 }))
    const res = await call({ body: photos(1) })
    expect(res.statusCode).toBe(503)
    expect(db.released('sync')).toBe(1)
  })

  it('is rate-limited per account', async () => {
    const codes = []
    for (let i = 0; i < 10; i++) codes.push((await call({ body: photos(1) })).statusCode)
    expect(codes.slice(0, 8).every(c => c === 200)).toBe(true)
    expect(codes.slice(8).every(c => c === 429)).toBe(true)
  })
})
