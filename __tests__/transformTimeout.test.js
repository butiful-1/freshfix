// Regression for the 2026-12-01 production timeouts: /api/transform ran past Vercel's
// old 55 s limit (504) while the iPhone had already stopped waiting at 50 s.
// All Anthropic calls are mocked with fake timers — no network, nothing paid.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { openGate } from './helpers/usageFakes.js'
import { requestTransform, TRANSFORM_TIMEOUT_MS, TRY_AGAIN_AFTER_MS } from '../src/transformRequest.js'

function streamingRes() {
  const r = { statusCode: 200, headers: {}, chunks: [], ended: false, headersSent: false, listeners: {} }
  r.setHeader = (k, v) => { r.headers[k] = v }
  r.flushHeaders = () => { r.headersSent = true }
  r.write = (c) => { r.headersSent = true; r.chunks.push(String(c)); return true }
  r.end = (c) => { if (c) r.chunks.push(String(c)); r.headersSent = true; r.ended = true }
  r.status = (c) => { r.statusCode = c; return r }
  r.json = (b) => { r.headersSent = true; r.chunks.push(JSON.stringify(b)); r.ended = true; return r }
  r.on = (ev, fn) => { r.listeners[ev] = fn }
  r.body = () => r.chunks.join('')
  return r
}

const good = { transformedRecipe: { name: 'Pozole con más fibra', servings: 4, ingredients: [{ amount: '2 tazas', item: 'maíz pozolero', note: '' }], instructions: ['Cuece el maíz.'] }, ingredientSwaps: [], whyTheseSwaps: 'Consulta a tu médico.', shoppingList: { pantry: ['maíz pozolero'] } }
const reqBody = { recipe: 'pozole', diets: ['GLP-1 Friendly'], dietaryPreferences: {}, healthGoal: 'Tengo alergia al cacahuate y quiero más fibra', language: 'es' }

describe('limits are consistent', () => {
  it('the phone waits less than the server allows, and the server allows far more than the failed 55 s', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    vi.resetModules(); vi.doMock('../api/_lib/usage.js', openGate); vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create: vi.fn() } } } }))
    const mod = await import('../api/transform.js')
    expect(mod.config.maxDuration).toBeGreaterThanOrEqual(120)
    expect(TRANSFORM_TIMEOUT_MS).toBeLessThan(mod.config.maxDuration * 1000)
    expect(TRANSFORM_TIMEOUT_MS).toBeGreaterThan(90000)
  })
  it('"Try again" (a second paid generation) is not offered while a healthy request can still finish', () => {
    expect(TRY_AGAIN_AFTER_MS).toBeGreaterThan(75000)
    expect(TRY_AGAIN_AFTER_MS).toBeLessThan(TRANSFORM_TIMEOUT_MS)
  })
})

describe('/api/transform on a slow (70 s) generation', () => {
  let create
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    create = vi.fn()
    vi.doMock('../api/_lib/usage.js', openGate); vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
  })
  afterEach(() => { vi.useRealTimers() })

  const slow = (ms, value, fail) => new Promise((resolve, reject) => setTimeout(() => fail ? reject(fail) : resolve({ content: [{ text: JSON.stringify(value) }], usage: { output_tokens: 3000 }, stop_reason: 'end_turn' }), ms))

  it('keeps the connection alive, then delivers the complete recipe (past the old 55 s kill point)', async () => {
    create.mockImplementationOnce(() => slow(70000, good))
    const { default: handler } = await import('../api/transform.js')
    const res = streamingRes()
    const done = handler({ method: 'POST', headers: {}, body: reqBody }, res)
    await vi.advanceTimersByTimeAsync(5000)
    expect(res.headersSent).toBe(false)                       // fast requests still use a normal response
    await vi.advanceTimersByTimeAsync(10000)                  // 15 s
    expect(res.headersSent).toBe(true); expect(res.statusCode).toBe(200)
    await vi.advanceTimersByTimeAsync(45000)                  // 60 s: well past the old 55 s limit
    expect(res.ended).toBe(false)
    expect(res.chunks.filter(c => c === ' ').length).toBeGreaterThanOrEqual(5)   // keep-alive bytes flowing
    await vi.advanceTimersByTimeAsync(15000); await done      // 75 s
    expect(res.ended).toBe(true)
    const data = JSON.parse(res.body())                        // leading whitespace is valid JSON
    expect(data.transformedRecipe.name).toBe('Pozole con más fibra')
    expect(data.language).toBe('es'); expect(data.appliedRestrictions).toContain('noPeanuts')
    expect(create.mock.calls[0][0].model).toBe('claude-sonnet-4-6')   // recipe model unchanged
    vi.clearAllTimers()
  })

  it('a quick request is a plain JSON response with no streaming', async () => {
    create.mockImplementationOnce(() => slow(2000, good))
    const { default: handler } = await import('../api/transform.js')
    const res = streamingRes(); const done = handler({ method: 'POST', headers: {}, body: reqBody }, res)
    await vi.advanceTimersByTimeAsync(3000); await done
    expect(res.chunks).toHaveLength(1); expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body()).transformedRecipe.name).toBe('Pozole con más fibra')
  })

  it('a failure after streaming began is reported as {error,status} (the client treats it as an error)', async () => {
    create.mockImplementationOnce(() => slow(30000, null, Object.assign(new Error('overloaded'), { status: 503 })))
    const { default: handler } = await import('../api/transform.js')
    const res = streamingRes(); const done = handler({ method: 'POST', headers: {}, body: reqBody }, res)
    await vi.advanceTimersByTimeAsync(31000); await done
    const data = JSON.parse(res.body())
    expect(data.error).toBeTruthy(); expect(data.status).toBe(503); expect(data.transformedRecipe).toBeUndefined()
  })

  it('allergy safeguard still runs on the slow path: peanut -> repair -> clean recipe', async () => {
    const withPeanut = { ...good, transformedRecipe: { ...good.transformedRecipe, ingredients: [{ amount: '1 cucharada', item: 'cacahuates molidos' }] } }
    const repaired = { ingredients: [{ amount: '1 cucharada', item: 'semillas de girasol' }], instructions: ['Cuece.'], shoppingList: { pantry: ['semillas de girasol'] } }
    create.mockImplementationOnce(() => slow(40000, withPeanut)).mockImplementationOnce(() => slow(6000, repaired))
    const { default: handler } = await import('../api/transform.js')
    const res = streamingRes(); const done = handler({ method: 'POST', headers: {}, body: reqBody }, res)
    await vi.advanceTimersByTimeAsync(50000); await done
    expect(create).toHaveBeenCalledTimes(2)
    const out = res.body()
    expect(out).not.toMatch(/cacahuate|maní/i)
    expect(JSON.parse(out).appliedRestrictions).toContain('noPeanuts')
  })

  it('an unresolved peanut is never delivered, even when streaming had started', async () => {
    const withPeanut = { ...good, transformedRecipe: { ...good.transformedRecipe, ingredients: [{ amount: '1', item: 'cacahuates' }] } }
    create.mockImplementationOnce(() => slow(30000, withPeanut)).mockImplementationOnce(() => slow(3000, { ingredients: [{ amount: '1', item: 'maní' }], instructions: ['x'], shoppingList: {} }))
    const { default: handler } = await import('../api/transform.js')
    const res = streamingRes(); const done = handler({ method: 'POST', headers: {}, body: reqBody }, res)
    await vi.advanceTimersByTimeAsync(40000); await done
    const data = JSON.parse(res.body())
    expect(data.error).toBeTruthy(); expect(data.status).toBe(500)
    expect(res.body()).not.toMatch(/cacahuates|maní/i)
  })
})

describe('requestTransform (phone side)', () => {
  const resp = (body, status = 200) => ({ ok: status < 400, status, text: async () => body })
  it('parses a keep-alive padded body', async () => {
    const data = await requestTransform('/api/transform', {}, { fetchImpl: async () => resp('      ' + JSON.stringify(good)) })
    expect(data.transformedRecipe.name).toBe('Pozole con más fibra')
  })
  it('an {error,status} body inside a 200 is an error', async () => {
    await expect(requestTransform('/x', {}, { fetchImpl: async () => resp('   ' + JSON.stringify({ error: 'busy', status: 503 })) })).rejects.toMatchObject({ status: 503, fromServer: true })
  })
  it('HTTP 504 with a non-JSON body is an error with its status', async () => {
    await expect(requestTransform('/x', {}, { fetchImpl: async () => resp('An error occurred', 504) })).rejects.toMatchObject({ status: 504, fromServer: false })
  })
  it('aborts when the signal fires', async () => {
    const c = new AbortController()
    // Like the real fetch: rejects at once if the signal was already aborted when it is called.
    const f = (_u, { signal }) => new Promise((_, rej) => { const stop = () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })); if (signal.aborted) stop(); else signal.addEventListener('abort', stop) })
    const p = requestTransform('/x', {}, { fetchImpl: f, signal: c.signal }); c.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })
})
