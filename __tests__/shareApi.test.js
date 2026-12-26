// /api/share (owner links) and /api/public-recipe (public read), against an
// in-memory Supabase stand-in. No network.
import { describe, it, expect, beforeEach } from 'vitest'
import shareHandler from '../api/share.js'
import publicHandler from '../api/public-recipe.js'
import { fakeAdmin, mockRes, req } from './helpers/fakeSupabase.js'
import { poisonRecipe, expectNoSecrets } from './helpers/poisonRecipe.js'

const KIM = { id: '11111111-1111-4111-8111-111111111111', email: 'kim@example.com' }
const PAT = { id: '22222222-2222-4222-8222-222222222222', email: 'pat@example.com' }
const SAVED = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
let admin
const call = async (method, opts = {}) => {
  const res = mockRes()
  await shareHandler(req(method, opts), res, { admin })
  return res
}

beforeEach(() => {
  admin = fakeAdmin({
    users: { kim: KIM, pat: PAT },
    tables: {
      saved_recipes: [{ id: SAVED, user_id: KIM.id, is_shared: true, recipe_data: poisonRecipe() }],
      profiles: [{ id: KIM.id, plan: 'free', swaps_used: 4 }],
    },
  })
})

describe('POST /api/share — Share Recipe', () => {
  it('needs a signed-in customer', async () => {
    expect((await call('POST', { body: { recipe: poisonRecipe(), sourceKey: 'u:1' } })).statusCode).toBe(401)
    expect((await call('POST', { token: 'forged', body: { recipe: poisonRecipe(), sourceKey: 'u:1' } })).statusCode).toBe(401)
  })

  it('creates a link for a new, unsaved recipe and stores only display fields', async () => {
    const res = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    expect(res.statusCode).toBe(200)
    expect(res.body.url).toBe(`https://old2new.app/recipe/${res.body.id}`)
    const row = admin.db.recipe_shares[0]
    expect(row).toMatchObject({ id: res.body.id, user_id: KIM.id, source_key: 'u:usage-1', revoked_at: null })
    expect(row.recipe.transformedRecipe.name).toBe('High Protein Brazilian Cheese Bread')
    expectNoSecrets(row.recipe)
  })

  it('sharing the same recipe again reuses its link (no duplicates) and refreshes the content', async () => {
    const a = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    const edited = poisonRecipe(); edited.transformedRecipe.name = 'Renamed'
    const b = await call('POST', { token: 'kim', body: { recipe: edited, sourceKey: 'u:usage-1' } })
    expect(b.body.id).toBe(a.body.id)
    expect(b.body.reused).toBe(true)
    expect(admin.db.recipe_shares).toHaveLength(1)
    expect(admin.db.recipe_shares[0].recipe.transformedRecipe.name).toBe('Renamed')
  })

  it('never touches usage, profiles, plans or saved recipes — sharing costs nothing', async () => {
    await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    expect([...new Set(admin.touched)]).toEqual(['recipe_shares'])
    expect(admin.db.profiles).toEqual([{ id: KIM.id, plan: 'free', swaps_used: 4 }])
    expect(admin.db.saved_recipes).toHaveLength(1)
  })

  it('rejects bad input', async () => {
    expect((await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'bad key!' } })).statusCode).toBe(400)
    expect((await call('POST', { token: 'kim', body: { recipe: { nope: 1 }, sourceKey: 'u:1' } })).statusCode).toBe(400)
    expect((await call('POST', { token: 'kim', body: 'not json' })).statusCode).toBe(400)
  })

  it('reports "sharing unavailable" (not a crash) before migration 009 is installed', async () => {
    admin = fakeAdmin({ users: { kim: KIM }, missing: ['recipe_shares'] })
    const res = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:1' } })
    expect(res.statusCode).toBe(503)
    expect(res.body.code).toBe('sharing_unavailable')
  })
})

describe('DELETE /api/share — Stop sharing', () => {
  it('disables the link; the next share makes a NEW link, the old one stays dead', async () => {
    const a = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    expect((await call('DELETE', { token: 'kim', body: { id: a.body.id } })).statusCode).toBe(200)
    expect(admin.db.recipe_shares[0].revoked_at).toBeTruthy()
    const b = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    expect(b.body.id).not.toBe(a.body.id)
    expect(admin.db.recipe_shares.find(r => r.id === a.body.id).revoked_at).toBeTruthy()
  })

  it('stops an older saved-recipe link without deleting the saved recipe', async () => {
    expect((await call('DELETE', { token: 'kim', body: { savedRecipeId: SAVED } })).statusCode).toBe(200)
    expect(admin.db.saved_recipes).toEqual([expect.objectContaining({ id: SAVED, is_shared: false })])
  })

  it('cannot stop someone else\'s links', async () => {
    const a = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:usage-1' } })
    await call('DELETE', { token: 'pat', body: { id: a.body.id } })
    await call('DELETE', { token: 'pat', body: { savedRecipeId: SAVED } })
    expect(admin.db.recipe_shares[0].revoked_at).toBeNull()
    expect(admin.db.saved_recipes[0].is_shared).toBe(true)
  })
})

describe('GET /api/share — my links', () => {
  it('lists only my active links, without private data', async () => {
    await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:1' } })
    const stopped = await call('POST', { token: 'kim', body: { recipe: poisonRecipe(), sourceKey: 'u:2' } })
    await call('DELETE', { token: 'kim', body: { id: stopped.body.id } })
    await call('POST', { token: 'pat', body: { recipe: poisonRecipe(), sourceKey: 'u:3' } })
    const res = await call('GET', { token: 'kim' })
    expect(res.body.shares.map(s => s.sourceKey)).toEqual(['u:1'])
    expect(Object.keys(res.body.shares[0]).sort()).toEqual(['createdAt', 'id', 'imageUrl', 'name', 'sourceKey', 'url'])
    expectNoSecrets(res.body)
  })
})

describe('GET /api/public-recipe — the public page', () => {
  const env = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service' }
  const get = async (id, rows) => {
    const res = mockRes()
    await publicHandler(req('GET', { query: { id } }), res, { env, fetchImpl: async (u) => ({ ok: true, json: async () => rows(u) }) })
    return res
  }
  const ID = '47ec82d0-47a6-47b2-8097-75eb52af907a'

  it('returns one sanitized recipe, no sign-in needed', async () => {
    const res = await get(ID, (u) => u.includes('recipe_shares') ? [] : [{ recipe_data: poisonRecipe() }])
    expect(res.statusCode).toBe(200)
    expect(res.body.recipe.transformedRecipe.ingredients).toHaveLength(2)
    expect(res.headers['access-control-allow-origin']).toBe('*')
    expect(res.headers['cache-control']).toMatch(/s-maxage=30/)
    expectNoSecrets(res.body)
  })

  it('private, stopped, unknown or malformed links are simply "not found"', async () => {
    expect((await get(ID, () => [])).statusCode).toBe(404)
    expect((await get('../../etc', () => [{ recipe_data: poisonRecipe() }])).statusCode).toBe(404)
    expect((await get(undefined, () => [{ recipe_data: poisonRecipe() }])).statusCode).toBe(404)
  })

  it('is read-only', async () => {
    const res = mockRes()
    await publicHandler(req('POST', { query: { id: ID } }), res, { env })
    expect(res.statusCode).toBe(405)
  })
})
