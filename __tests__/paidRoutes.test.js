// The four consumer routes that cost money, driven through their real handlers
// with the providers and Supabase replaced by in-memory fakes. Nothing here
// reaches a network and nothing is billed.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSupabase, mockRes } from './helpers/usageFakes.js'

const ENV = { ...process.env }
const FREE = { id: '11111111-1111-4111-8111-111111111111', email: 'free@example.com' }
const PLUS = { id: '22222222-2222-4222-8222-222222222222', email: 'plus@example.com' }
const month = new Date().toISOString().slice(0, 7)
const recipe = (name = 'Lighter Lasagna') => ({
  transformedRecipe: { name, servings: 4, prepTime: '15 mins', cookTime: '30 mins', ingredients: [{ amount: '1 lb', item: 'ground turkey', note: '' }], instructions: ['Cook.'] },
  originalName: 'Lasagna', ingredientSwaps: [], caloriesBefore: 600, caloriesAfter: 400,
  macros: { before: { protein: 1, carbs: 1, fat: 1, fiber: 1 }, after: { protein: 1, carbs: 1, fat: 1, fiber: 1 } },
  whyTheseSwaps: 'Leaner.', shoppingList: { produce: [], protein: [], dairy: [], pantry: [], other: [] }, encouragement: 'Nice!', imagePrompt: 'A plated lasagna.',
})
const modelReply = (r) => ({ content: [{ text: JSON.stringify(r) }], usage: { output_tokens: 10 }, stop_reason: 'end_turn' })

let db, create, image
const load = async (route) => (await import(`../api/${route}.js`)).default
const call = async (route, { token, body, headers = {}, method = 'POST' } = {}) => {
  const handler = await load(route)
  const res = mockRes()
  await handler({ method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-forwarded-for': '203.0.113.9', ...headers }, body }, res)
  return res
}
const transformBody = (over = {}) => ({ recipe: 'Classic lasagna with beef and ricotta', diets: ['Mediterranean'], dietaryPreferences: {}, healthGoal: '', language: 'en', ...over })

beforeEach(() => {
  vi.resetModules()
  process.env = { ...ENV, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-test', ANTHROPIC_API_KEY: 'sk-ant-test', OPENAI_API_KEY: 'sk-test' }
  db = fakeSupabase({
    users: { 'tok-free': FREE, 'tok-plus': PLUS },
    profiles: { [FREE.id]: { plan: 'free', swaps_used: 0, swaps_month: month }, [PLUS.id]: { plan: 'wellness', swaps_used: 0, swaps_month: month } },
  })
  create = vi.fn(async () => modelReply(recipe()))
  image = vi.fn(async (prompt) => ({ imageUrl: 'https://img.example/a.png', imagePrompt: prompt, imageModel: 'gpt-image-2.6-flare', imageGeneratedAt: 'now', storagePath: 'a.png' }))
  vi.doMock('@supabase/supabase-js', () => ({ createClient: () => db.client }))
  vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
  vi.doMock('../api/_lib/generateFoodImage.js', () => ({ generateFoodImage: image, IMAGE_MODEL: 'gpt-image-2.6-flare' }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => { process.env = ENV; vi.restoreAllMocks() })

describe('/api/transform — who may generate, and what is counted', () => {
  it('a signed-in free user: recipe delivered, counted once by the server, count returned to the app', async () => {
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(200)
    expect(res.body.transformedRecipe.name).toBe('Lighter Lasagna')
    expect(res.body.usage).toMatchObject({ used: 1, limit: 3, month })
    expect(db.state.profiles[FREE.id].swaps_used).toBe(1)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('free plan: 3 succeed, the 4th is refused BEFORE the model is called', async () => {
    db.state.profiles[FREE.id].swaps_used = 3
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(403)
    expect(res.body).toMatchObject({ code: 'limit_reached', used: 3, limit: 3 })
    expect(create).not.toHaveBeenCalled()
  })

  it('Membership (20) and existing Premium (150) subscribers get their allowances', async () => {
    db.state.profiles[PLUS.id].swaps_used = 19
    expect((await call('transform', { token: 'tok-plus', body: transformBody() })).body.usage).toMatchObject({ used: 20, limit: 20 })
    expect((await call('transform', { token: 'tok-plus', body: transformBody() })).body.code).toBe('limit_reached')
    db.state.profiles[PLUS.id].plan = 'family'
    expect((await call('transform', { token: 'tok-plus', body: transformBody() })).body.usage).toMatchObject({ used: 21, limit: 150 })
  })

  it('members who bought before the price change keep their purchased allowance (server-only list)', async () => {
    process.env.LEGACY_MONTHLY_LIMITS = JSON.stringify({ [PLUS.id]: 50 })
    db.state.profiles[PLUS.id].swaps_used = 20
    expect((await call('transform', { token: 'tok-plus', body: transformBody() })).body.usage).toMatchObject({ used: 21, limit: 50 })
    // a lapsed subscription falls back to Free: the legacy allowance never applies to a free account
    db.state.profiles[PLUS.id].plan = 'free'
    expect((await call('transform', { token: 'tok-plus', body: transformBody() })).body.code).toBe('limit_reached')
    // everyone else is unaffected, and a malformed setting is ignored
    expect((await call('transform', { token: 'tok-free', body: transformBody() })).body.usage).toMatchObject({ limit: 3 })
    process.env.LEGACY_MONTHLY_LIMITS = 'not json'
    db.state.profiles[PLUS.id].plan = 'wellness'
    expect((await call('transform', { token: 'tok-plus', body: transformBody() })).body.code).toBe('limit_reached')
  })

  it('Español: same rules, the language reaches the model and comes back', async () => {
    create.mockResolvedValueOnce(modelReply(recipe('Lasaña más ligera')))
    const res = await call('transform', { token: 'tok-free', body: transformBody({ language: 'es', healthGoal: 'quiero más fibra' }) })
    expect(res.statusCode).toBe(200)
    expect(res.body.language).toBe('es')
    expect(res.body.usage.used).toBe(1)
    expect(JSON.stringify(create.mock.calls[0][0].messages)).toMatch(/Spanish|español/i)
  })

  it('a provider failure does not consume a transformation', async () => {
    create.mockRejectedValueOnce(Object.assign(new Error('overloaded'), { status: 503 }))
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(503)
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
    expect(db.released('transform')).toBe(1)
    expect((await call('transform', { token: 'tok-free', body: transformBody() })).body.usage.used).toBe(1)
  })

  it('a provider timeout does not consume a transformation', async () => {
    create.mockRejectedValueOnce(Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' }))
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(500)
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
  })

  it('an unusable model answer or an unresolved allergy conflict is not counted', async () => {
    create.mockResolvedValueOnce({ content: [{ text: 'not json at all' }] })
    expect((await call('transform', { token: 'tok-free', body: transformBody() })).statusCode).toBe(500)
    const withPeanut = recipe(); withPeanut.transformedRecipe.ingredients.push({ amount: '2 tbsp', item: 'peanut butter', note: '' })
    create.mockResolvedValueOnce(modelReply(withPeanut)).mockRejectedValueOnce(new Error('repair failed'))
    const res = await call('transform', { token: 'tok-free', body: transformBody({ dietaryPreferences: { noPeanuts: true } }) })
    expect(res.statusCode).toBe(500)
    expect(res.body.transformedRecipe).toBeUndefined()
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
  })

  it('if the person stopped waiting before the recipe was ready, it is not counted', async () => {
    const handler = await load('transform')
    const res = mockRes()
    create.mockImplementationOnce(async () => { res.listeners.close?.(); return modelReply(recipe()) })   // connection closes mid-generation
    await handler({ method: 'POST', headers: { authorization: 'Bearer tok-free' }, body: transformBody() }, res)
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
    expect(db.released('transform')).toBe(1)
  })

  it('parallel requests cannot overshoot: one slot left, two requests, one recipe', async () => {
    db.state.profiles[FREE.id].swaps_used = 2
    let release; const hold = new Promise(r => { release = r })
    create.mockImplementation(async () => { await hold; return modelReply(recipe()) })
    const a = call('transform', { token: 'tok-free', body: transformBody() })
    await new Promise(r => setTimeout(r, 5))
    const b = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(b.body.code).toBe('limit_reached')
    release()
    expect((await a).body.usage.used).toBe(3)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('too many requests in a row are refused before the model is called', async () => {
    db.state.profiles[PLUS.id].plan = 'family'
    for (let i = 0; i < 6; i++) expect((await call('transform', { token: 'tok-plus', body: transformBody() })).statusCode).toBe(200)
    const res = await call('transform', { token: 'tok-plus', body: transformBody() })
    expect(res.statusCode).toBe(429)
    expect(res.body.code).toBe('rate_limited')
    expect(create).toHaveBeenCalledTimes(6)
  })

  it('an invalid or expired token is refused — it never falls back to the old-app lane', async () => {
    const res = await call('transform', { token: 'forged', body: transformBody() })
    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('auth_required')
    expect(create).not.toHaveBeenCalled()
    expect(db.state.events.size).toBe(0)
  })

  it('a request body cannot pick its own identity, plan or count', async () => {
    db.state.profiles[FREE.id].swaps_used = 5
    const res = await call('transform', { token: 'tok-free', body: transformBody({ userId: PLUS.id, plan: 'family', swaps_used: 0, limit: 999 }) })
    expect(res.body.code).toBe('limit_reached')
  })

  it('oversized input is rejected without reserving or calling the model', async () => {
    const res = await call('transform', { token: 'tok-free', body: transformBody({ recipe: 'x'.repeat(20001) }) })
    expect(res.statusCode).toBe(400)
    expect(create).not.toHaveBeenCalled()
    expect(db.state.events.size).toBe(0)
  })

  it('if usage cannot be checked the route fails closed (no free generation)', async () => {
    db.state.rpcError = { code: '57014', message: 'canceling statement due to statement timeout' }
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(503)
    expect(create).not.toHaveBeenCalled()
  })

  it('missing server configuration fails closed', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(503)
    expect(create).not.toHaveBeenCalled()
  })
})

describe('app versions released before this change (no sign-in token)', () => {
  it('still work, through the capped lane, and are not counted against any account', async () => {
    const res = await call('transform', { body: transformBody() })
    expect(res.statusCode).toBe(200)
    expect(res.body.transformedRecipe).toBeTruthy()
    expect(res.body.usage).toBeUndefined()
    const [, args] = db.state.calls.find(c => c[0] === 'usage_begin')
    expect(args.p_user_id).toBeNull()
    expect(args.p_actor).toMatch(/^ip:[0-9a-f]{32}$/)
    expect(args.p_actor).not.toContain('203.0.113.9')            // address is stored hashed
  })
  it('are capped per address', async () => {
    for (let i = 0; i < 5; i++) expect((await call('transform', { body: transformBody() })).statusCode).toBe(200)
    expect((await call('transform', { body: transformBody() })).statusCode).toBe(429)
    expect(create).toHaveBeenCalledTimes(5)
  })
  it('claiming to be an old app does not help: headers and body fields are ignored', async () => {
    db.state.legacyLane = false
    const res = await call('transform', { body: transformBody({ appVersion: '1.0', legacy: true }), headers: { origin: 'capacitor://localhost', 'user-agent': 'Old2New/1.0 iOS', 'x-app-version': '1.0' } })
    expect(res.statusCode).toBe(401)
    expect(res.body.code).toBe('auth_required')
    expect(create).not.toHaveBeenCalled()
    expect((await call('transform', { token: 'tok-free', body: transformBody() })).statusCode).toBe(200)   // signed-in users unaffected
  })
})

describe('/api/generate-image — image-only retry', () => {
  it('generates an image without touching the recipe count, and ties it to the recipe', async () => {
    const t = await call('transform', { token: 'tok-free', body: transformBody({ language: 'es' }) })
    const res = await call('generate-image', { token: 'tok-free', body: { imagePrompt: t.body.imagePrompt, transformId: t.body.usage.id } })
    expect(res.statusCode).toBe(200)
    expect(res.body.imageUrl).toMatch(/^https:/)
    expect(Object.keys(res.body).sort()).toEqual(['imageGeneratedAt', 'imageModel', 'imagePrompt', 'imageUrl'])   // no recipe text, no language change
    expect(db.state.profiles[FREE.id].swaps_used).toBe(1)
    expect(create).toHaveBeenCalledTimes(1)                                    // no second recipe generation
    expect(db.state.calls.filter(c => c[0] === 'usage_begin').pop()[1]).toMatchObject({ p_kind: 'image', p_parent_id: t.body.usage.id })
  })
  it('works at the monthly recipe limit: a retry is never a second recipe charge', async () => {
    db.state.profiles[FREE.id].swaps_used = 5
    const res = await call('generate-image', { token: 'tok-free', body: { imagePrompt: 'A plated lasagna.' } })
    expect(res.statusCode).toBe(200)
    expect(db.state.profiles[FREE.id].swaps_used).toBe(5)
  })
  it('a failed image is released so the retry stays available', async () => {
    image.mockRejectedValueOnce(new Error('provider down'))
    expect((await call('generate-image', { token: 'tok-free', body: { imagePrompt: 'p' } })).statusCode).toBe(500)
    expect(db.released('image')).toBe(1)
    expect((await call('generate-image', { token: 'tok-free', body: { imagePrompt: 'p' } })).statusCode).toBe(200)
  })
  it('has its own abuse limit, and refuses before the provider is called', async () => {
    for (let i = 0; i < 8; i++) expect((await call('generate-image', { token: 'tok-free', body: { imagePrompt: 'p' } })).statusCode).toBe(200)
    expect((await call('generate-image', { token: 'tok-free', body: { imagePrompt: 'p' } })).statusCode).toBe(429)
    expect(image).toHaveBeenCalledTimes(8)
  })
  it('rejects a forged token and an oversized prompt', async () => {
    expect((await call('generate-image', { token: 'forged', body: { imagePrompt: 'p' } })).statusCode).toBe(401)
    expect((await call('generate-image', { token: 'tok-free', body: { imagePrompt: 'p'.repeat(4001) } })).statusCode).toBe(400)
    expect(image).not.toHaveBeenCalled()
  })
})

describe('/api/suggest and /api/sync-recipe', () => {
  const ideas = [1, 2, 3, 4, 5].map(i => ({ name: `Idea ${i}`, description: 'Tasty and simple.', tags: [] }))
  it('suggestions need the gate, are limited separately, and are not transformations', async () => {
    create.mockImplementation(async () => ({ content: [{ text: JSON.stringify({ ideas }) }] }))
    const res = await call('suggest', { token: 'tok-free', body: { mealType: 'Dinner', filters: [], dietaryPreferences: {}, language: 'es' } })
    expect([200, 500]).toContain(res.statusCode)                 // shape of ideas is the route's own business
    expect(db.state.calls.find(c => c[0] === 'usage_begin')[1]).toMatchObject({ p_kind: 'suggest', p_user_id: FREE.id })
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
    expect((await call('suggest', { token: 'forged', body: { mealType: 'Dinner' } })).statusCode).toBe(401)
  })
  it('a failed suggestion or re-sync is released', async () => {
    create.mockRejectedValue(Object.assign(new Error('down'), { status: 503 }))
    expect((await call('suggest', { token: 'tok-free', body: { mealType: 'Dinner' } })).statusCode).toBe(503)
    expect((await call('sync-recipe', { token: 'tok-free', body: { recipe: recipe(), dietaryPreferences: {} } })).statusCode).toBe(503)
    expect(db.released('suggest')).toBe(1); expect(db.released('sync')).toBe(1)
  })
  it('ingredient re-sync: gated, keeps the recipe language, never a transformation', async () => {
    create.mockResolvedValueOnce({ content: [{ text: JSON.stringify({ instructions: ['Cocinar.'], shoppingList: { produce: [], protein: [], dairy: [], pantry: [], other: [] } }) }] })
    const r = { ...recipe('Lasaña'), language: 'es' }
    const res = await call('sync-recipe', { token: 'tok-free', body: { recipe: r, dietaryPreferences: {} } })
    expect(res.statusCode).toBe(200)
    expect(res.body.language).toBe('es')
    expect(res.body.transformedRecipe.instructions).toEqual(['Cocinar.'])
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
    expect(db.committed('sync')).toBe(1)
  })
})

describe('before the database migration is installed', () => {
  beforeEach(() => {
    db = fakeSupabase({ ledgerInstalled: false, users: { 'tok-free': FREE }, profiles: { [FREE.id]: { plan: 'free', swaps_used: 2, swaps_month: month } } })
  })
  it('the routes keep working, the server (not the browser) counts, and the allowance still applies', async () => {
    const res = await call('transform', { token: 'tok-free', body: transformBody() })
    expect(res.statusCode).toBe(200)
    expect(res.body.usage).toMatchObject({ used: 3, limit: 3 })
    expect(db.state.profiles[FREE.id].swaps_used).toBe(3)
    expect((await call('transform', { token: 'tok-free', body: transformBody() })).body.code).toBe('limit_reached')
  })
  it('a failed recipe is still not counted, and forged tokens are still refused', async () => {
    create.mockRejectedValueOnce(new Error('down'))
    await call('transform', { token: 'tok-free', body: transformBody() })
    expect(db.state.profiles[FREE.id].swaps_used).toBe(2)
    expect((await call('transform', { token: 'forged', body: transformBody() })).statusCode).toBe(401)
  })
})

describe('the paid agent API is separate and unchanged', () => {
  it('does not use the consumer gate and keeps its own payment check', async () => {
    const { readFileSync } = await import('node:fs')
    for (const f of ['api/agent/transform.js', 'api/agent/transform-image.js']) {
      const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
      expect(src).not.toMatch(/_lib\/usage\.js/)
      expect(src).toMatch(/verifyPayment/)
      expect(src).toMatch(/settlePayment/)
    }
  })
})
