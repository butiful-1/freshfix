// Recipe links (1.2.0): a link without the recipe is never sent to the model
// and never uses a Recipe Upgrade.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { linkOnlyProblem, isSocialLink, findLinks } from '../src/recipeLinks.js'
import { fakeSupabase, mockRes } from './helpers/usageFakes.js'
import { en, es } from '../src/i18n/messages/index.js'

describe('linkOnlyProblem', () => {
  it('flags a bare link, social or not', () => {
    expect(linkOnlyProblem('https://www.facebook.com/share/r/1AbCdEf/')).toEqual({ code: 'link_only', social: true })
    expect(linkOnlyProblem('  https://vm.tiktok.com/ZMabc123/  ')).toEqual({ code: 'link_only', social: true })
    expect(linkOnlyProblem('instagram.com/reel/C9xyz')).toEqual({ code: 'link_only', social: true })
    expect(linkOnlyProblem('https://youtu.be/dQw4w9WgXcQ')).toEqual({ code: 'link_only', social: true })
    expect(linkOnlyProblem('https://www.allrecipes.com/recipe/12345/chicken-pot-pie/')).toEqual({ code: 'link_only', social: false })
    expect(linkOnlyProblem('try this! https://pin.it/abc')).toEqual({ code: 'link_only', social: true })
    expect(linkOnlyProblem('https://a.com/x https://b.com/y')).toMatchObject({ code: 'link_only' })
  })
  it('lets real recipes and dish names through, even with a link in them', () => {
    expect(linkOnlyProblem('Chicken pot pie')).toBeNull()
    expect(linkOnlyProblem('Grandma’s meatloaf https://facebook.com/groups/x')).toBeNull()
    expect(linkOnlyProblem('Lasaña de la abuela')).toBeNull()
    const pasted = 'Pound cake\n2 cups flour\n1 cup sugar\nBake at 350. From https://www.instagram.com/p/xyz'
    expect(linkOnlyProblem(pasted)).toBeNull()
    expect(linkOnlyProblem('1/2 cup butter, 2 eggs, mix and bake 30 min')).toBeNull()   // no false positives on fractions
  })
  it('recognises social hosts precisely', () => {
    expect(isSocialLink('https://m.facebook.com/story.php?id=1')).toBe(true)
    expect(isSocialLink('https://notfacebook.com/x')).toBe(false)
    expect(findLinks('see www.example.com/recipe')).toHaveLength(1)
  })
  it('English and Spanish messages exist', () => {
    for (const k of ['common.linkOnly', 'common.linkOnlySocial']) { expect(en[k]).toMatch(/link/i); expect(es[k]).toMatch(/enlace/i) }
  })
})

describe('/api/transform with a link only', () => {
  const ENV = { ...process.env }
  const FREE = { id: '11111111-1111-4111-8111-111111111111', email: 'free@example.com' }
  let db, create
  beforeEach(() => {
    vi.resetModules()
    process.env = { ...ENV, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-test', ANTHROPIC_API_KEY: 'sk-ant-test' }
    db = fakeSupabase({ users: { 'tok-free': FREE }, profiles: { [FREE.id]: { plan: 'free', swaps_used: 0, swaps_month: new Date().toISOString().slice(0, 7) } } })
    create = vi.fn()
    vi.doMock('@supabase/supabase-js', () => ({ createClient: () => db.client }))
    vi.doMock('@anthropic-ai/sdk', () => ({ default: class { constructor() { this.messages = { create } } } }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(() => { process.env = ENV; vi.restoreAllMocks() })

  it('is refused before the model or the allowance is touched, in the customer’s language', async () => {
    const handler = (await import('../api/transform.js')).default
    for (const [language, rx] of [['en', /can't open links/], ['es', /no puede abrir enlaces/]]) {
      const res = mockRes()
      await handler({ method: 'POST', headers: { authorization: 'Bearer tok-free' }, body: { recipe: 'https://www.facebook.com/reel/123', diets: ['Keto'], language } }, res)
      expect(res.statusCode).toBe(400)
      expect(res.body).toMatchObject({ code: 'link_only', social: true })
      expect(res.body.error).toMatch(rx)
    }
    expect(create).not.toHaveBeenCalled()
    expect(db.state.profiles[FREE.id].swaps_used).toBe(0)
  })
})
