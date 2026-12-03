// The app side of server-enforced usage: every paid request carries the sign-in
// token, an expired token is refreshed once, and the server's answers are surfaced.
import { describe, it, expect, vi } from 'vitest'
import { apiFetch, accessToken, withAuth } from '../src/apiAuth.js'
import { requestTransform } from '../src/transformRequest.js'
import { fetchRecipeImage } from '../src/recipeImage.js'

const json = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) })

describe('apiFetch', () => {
  it('adds the bearer token and keeps other headers', async () => {
    const f = vi.fn(async () => json(200, {}))
    await apiFetch('/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }, { fetchImpl: f, getToken: async () => 'abc', refresh: async () => null })
    expect(f.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer abc' })
  })
  it('sends no Authorization header when there is no session (never a fake one)', async () => {
    const f = vi.fn(async () => json(200, {}))
    await apiFetch('/api/x', {}, { fetchImpl: f, getToken: async () => null, refresh: async () => null })
    expect(f.mock.calls[0][1].headers).toEqual({})
    expect(withAuth({ a: 1 }, null)).toEqual({ a: 1 })
  })
  it('on 401 refreshes the session once and repeats the request', async () => {
    const f = vi.fn().mockResolvedValueOnce(json(401, { code: 'auth_required' })).mockResolvedValueOnce(json(200, { ok: true }))
    const refresh = vi.fn(async () => 'new')
    const res = await apiFetch('/api/x', {}, { fetchImpl: f, getToken: async () => 'old', refresh })
    expect(res.status).toBe(200)
    expect(f).toHaveBeenCalledTimes(2)
    expect(f.mock.calls[1][1].headers.Authorization).toBe('Bearer new')
    expect(refresh).toHaveBeenCalledTimes(1)
  })
  it('does not loop: a second 401, or no fresh token, is returned to the caller', async () => {
    const f = vi.fn(async () => json(401, {}))
    expect((await apiFetch('/api/x', {}, { fetchImpl: f, getToken: async () => 'old', refresh: async () => 'new' })).status).toBe(401)
    expect(f).toHaveBeenCalledTimes(2)
    f.mockClear()
    expect((await apiFetch('/api/x', {}, { fetchImpl: f, getToken: async () => 'old', refresh: async () => null })).status).toBe(401)
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('never repeats a request that reached paid work (only 401 is retried)', async () => {
    for (const status of [403, 429, 500, 503]) {
      const f = vi.fn(async () => json(status, {}))
      await apiFetch('/api/x', {}, { fetchImpl: f, getToken: async () => 't', refresh: async () => 'new' })
      expect(f).toHaveBeenCalledTimes(1)
    }
  })
  it('accessToken never hangs on a stalled session lookup', async () => {
    const stalled = { auth: { getSession: () => new Promise(() => {}) } }
    expect(await accessToken({ timeoutMs: 20, client: stalled })).toBeNull()
    expect(await accessToken({ client: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } } })).toBe('tok')
    expect(await accessToken({ client: { auth: { getSession: async () => { throw new Error('x') } } } })).toBeNull()
  })
})

describe('requestTransform / fetchRecipeImage', () => {
  const send = (reply, seen = []) => async (url, init) => { seen.push({ url, init }); return reply }
  it('surface the server limit and rate answers with their codes', async () => {
    await expect(requestTransform('/api/transform', {}, { send: send(json(403, { error: 'limit', code: 'limit_reached', used: 5, limit: 5 })) }))
      .rejects.toMatchObject({ status: 403, code: 'limit_reached', usage: { used: 5, limit: 5 } })
    await expect(requestTransform('/api/transform', {}, { send: send(json(429, { error: 'slow down', code: 'rate_limited' })) }))
      .rejects.toMatchObject({ status: 429, code: 'rate_limited' })
  })
  it('returns the recipe together with the server count', async () => {
    const data = await requestTransform('/api/transform', { language: 'es' }, { send: send(json(200, { transformedRecipe: { name: 'Pozole' }, language: 'es', usage: { id: 'u1', used: 3, limit: 5 } })) })
    expect(data.usage).toEqual({ id: 'u1', used: 3, limit: 5 })
    expect(data.language).toBe('es')
  })
  it('image retry sends only the image prompt and the recipe it belongs to — no recipe text, no language', async () => {
    const seen = []
    await fetchRecipeImage('/api/generate-image', 'A bowl of pozole', { transformId: 'u1', send: send(json(200, { imageUrl: 'https://x/y.png' }), seen) })
    expect(JSON.parse(seen[0].init.body)).toEqual({ imagePrompt: 'A bowl of pozole', transformId: 'u1' })
    expect(seen[0].url).toBe('/api/generate-image')
  })
  it('a limited or failed image rejects so the spinner stops and Retry stays available', async () => {
    await expect(fetchRecipeImage('/x', 'p', { send: send(json(429, { code: 'rate_limited' })) })).rejects.toMatchObject({ status: 429 })
  })
})
