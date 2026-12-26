// Link previews (crawler HTML), the app's share client, and the new screens.
import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { handlePreviewRequest, previewFor, ogHtml } from '../src/linkPreview.js'
import { shareSourceKey, existingShareUrl, createShareLink, stopSharingRecipe, facebookShareUrl } from '../src/shareClient.js'
import { sanitizePublicRecipe } from '../src/publicRecipe.js'
import { drawBrandMark, imageFileName } from '../src/shareImage.js'
import { poisonRecipe, expectNoSecrets, IMAGE } from './helpers/poisonRecipe.js'
import { I18nProvider } from '../src/i18n/index.jsx'

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }

const ID = '47ec82d0-47a6-47b2-8097-75eb52af907a'
const FB_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
const env = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service' }
const rowsFetch = (rows) => async () => ({ ok: true, json: async () => rows })

describe('link previews for Facebook and other crawlers', () => {
  const request = (path, ua) => new Request(`https://old2new.app${path}`, { headers: { 'user-agent': ua } })

  it('gives the crawler the recipe\'s own title, description and photo', async () => {
    const res = await handlePreviewRequest(request(`/recipe/${ID}`, FB_UA), { env, fetchImpl: rowsFetch([{ recipe: poisonRecipe() }]) })
    const html = await res.text()
    expect(res.headers.get('content-type')).toMatch(/text\/html/)
    expect(html).toContain('<meta property="og:title" content="High Protein Brazilian Cheese Bread | Old2New"/>')
    expect(html).toContain('<meta property="og:description" content="148 cal per serving · High Protein, Diabetic Friendly · Healthier recipe on Old2New"/>')
    expect(html).toContain(`<meta property="og:image" content="${IMAGE}"/>`)
    expect(html).toContain(`<meta property="og:url" content="https://old2new.app/recipe/${ID}"/>`)
    expect(html).toContain('og:image:alt')
    expectNoSecrets(html)
  })

  it('normal visitors pass through to the app (no preview page)', async () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
    expect(await handlePreviewRequest(request(`/recipe/${ID}`, ua), { env })).toBeUndefined()
    expect(await handlePreviewRequest(request('/', FB_UA), { env })).toBeUndefined()
    expect(await handlePreviewRequest(request('/recipes/pozole', FB_UA), { env })).toBeUndefined()
  })

  it('private, stopped or unknown links get the generic Old2New card (nothing revealed)', async () => {
    const p = await previewFor(ID, { env, fetchImpl: rowsFetch([]) })
    expect(p).toMatchObject({ found: false, title: 'Old2New Healthy Recipes', imageUrl: 'https://old2new.app/og-image.png' })
  })

  it('escapes recipe text in the HTML', () => {
    const html = ogHtml({ title: '"><script>x</script>', description: 'a&b', imageUrl: IMAGE, imageAlt: '<b>', recipeUrl: 'u' })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&quot;&gt;&lt;script&gt;')
  })
})

describe('share client', () => {
  it('one stable key per recipe, before and after saving', () => {
    const fresh = { id: 1789, usageId: '9f1c2c4e-1111-4111-8111-111111111111' }
    const saved = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', usageId: fresh.usageId }
    expect(shareSourceKey(fresh)).toBe(`u:${fresh.usageId}`)
    expect(shareSourceKey(saved)).toBe(shareSourceKey(fresh))
    expect(shareSourceKey({ id: saved.id })).toBe(`s:${saved.id}`)
    expect(shareSourceKey({ id: 1789 })).toBe('t:1789')
    expect(shareSourceKey({ id: 1, usageId: 'a b/c?d' })).toBe('u:abcd')
  })

  it('finds an existing link (new-style or an older saved-recipe link)', () => {
    const shares = [{ id: ID, sourceKey: 'u:x', url: `https://old2new.app/recipe/${ID}` }]
    expect(existingShareUrl({ usageId: 'x' }, shares)).toBe(shares[0].url)
    expect(existingShareUrl({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', is_shared: true }, [])).toBe('https://old2new.app/recipe/cccccccc-cccc-4ccc-8ccc-cccccccccccc')
    expect(existingShareUrl({ id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', is_shared: false }, [])).toBeNull()
    expect(existingShareUrl({ id: 5 }, [])).toBeNull()
  })

  it('createShareLink posts the recipe with its key and returns the link', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: ID, url: `https://old2new.app/recipe/${ID}` }) }))
    const r = await createShareLink({ id: 7, usageId: 'u1', transformedRecipe: { name: 'X' } }, { fetchImpl })
    expect(r.url).toBe(`https://old2new.app/recipe/${ID}`)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('/api/share')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body).sourceKey).toBe('u:u1')
  })

  it('while the server table is not installed, a saved recipe falls back to its older link', async () => {
    const fetchImpl = async () => ({ ok: false, status: 503, json: async () => ({ code: 'sharing_unavailable', error: 'x' }) })
    const mark = vi.fn(async () => {})
    const saved = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', transformedRecipe: { name: 'X' } }
    const r = await createShareLink(saved, { fetchImpl, fallbackMarkShared: mark })
    expect(mark).toHaveBeenCalledWith(saved.id)
    expect(r.url).toBe(`https://old2new.app/recipe/${saved.id}`)
    await expect(createShareLink({ id: 5, transformedRecipe: { name: 'X' } }, { fetchImpl, fallbackMarkShared: mark })).rejects.toThrow()
  })

  it('stop sharing sends the link id and, for older links, the saved recipe id', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }))
    const recipe = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', usageId: 'u1', is_shared: true }
    await stopSharingRecipe(recipe, [{ id: ID, sourceKey: 'u:u1' }], { fetchImpl })
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ id: ID, savedRecipeId: recipe.id })
    expect(fetchImpl.mock.calls[0][1].method).toBe('DELETE')
  })

  it('Facebook link only passes the URL (Facebook forbids pre-filled post text)', () => {
    expect(facebookShareUrl(`https://old2new.app/recipe/${ID}`)).toBe(`https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fold2new.app%2Frecipe%2F${ID}`)
  })
})

describe('recipe image', () => {
  it('file name from the recipe name', () => {
    expect(imageFileName('Pozole Rojo GLP-1 con Más Fibra')).toBe('pozole-rojo-glp-1-con-mas-fibra-old2new.jpg')
    expect(imageFileName('')).toBe('recipe-old2new.jpg')
  })

  it('the brand mark is small and tucked in the bottom-right corner', () => {
    const ops = []
    const ctx = new Proxy({ measureText: (t) => ({ width: t.length * 14 }) }, {
      get: (o, k) => k in o ? o[k] : (...a) => ops.push([k, ...a]),
      set: (o, k, v) => { o[k] = v; return true },
    })
    const box = drawBrandMark(ctx, 1024, 1024)
    expect(box.x + box.w).toBeLessThan(1024)
    expect(box.y + box.h).toBeLessThan(1024)
    expect(box.w * box.h).toBeLessThan(1024 * 1024 * 0.03)   // under 3% of the photo
    expect(ops.find(o => o[0] === 'fillText')[1]).toBe('🌿 old2new.app')
  })
})

describe('screens', () => {
  const render = (el, lang = 'en') => {
    globalThis.localStorage = { getItem: (k) => (k === 'old2new_recipe_language' ? lang : null), setItem() {}, removeItem() {} }
    return renderToStaticMarkup(React.createElement(I18nProvider, null, el))
  }

  it('public page shows the full recipe, nutrition, share/copy actions and the invitation — nothing private', async () => {
    const { default: RecipeShareScreen } = await import('../src/components/RecipeShareScreen.jsx')
    const html = render(React.createElement(RecipeShareScreen, { recipeId: ID, initialRecipe: sanitizePublicRecipe(poisonRecipe()), onSignUp() {}, onLogin() {} }))
    for (const s of ['High Protein Brazilian Cheese Bread', 'tapioca flour', 'Heat oven to 400°F.', 'Nutrition per serving', '148', '12 g',
      '📣 Share Recipe', '📋 Copy Full Recipe', '🖼️ Share Recipe Image', 'Share on Facebook', 'Same comfort. Made new.', 'Old2New',
      'Create Your Own Healthier Recipe', 'Servings', '15 mins']) expect(html).toContain(s)
    expect(html).not.toContain('Stop sharing')
    expectNoSecrets(html)
  })

  it('public page in Spanish', async () => {
    const { default: RecipeShareScreen } = await import('../src/components/RecipeShareScreen.jsx')
    const html = render(React.createElement(RecipeShareScreen, { recipeId: ID, initialRecipe: sanitizePublicRecipe(poisonRecipe({ language: 'es' })), onSignUp() {}, onLogin() {} }), 'es')
    expect(html).toContain('Compartir receta')
    expect(html).toContain('Nutrición por porción')
  })

  it('results screen offers sharing right away — no save needed — and says the link is public', async () => {
    const { default: ResultsScreen } = await import('../src/components/ResultsScreen.jsx')
    const html = render(React.createElement(ResultsScreen, { result: { ...poisonRecipe(), id: 1789 }, savedRecipes: [], onSave() {}, onStartOver() {}, onShoppingList() {} }))
    expect(html).toContain('📣 Share Recipe')
    expect(html).toContain('Creates a public link anyone can open')
    expect(html).toContain('📋 Copy Full Recipe')
    expect(html).not.toContain('share-link-panel')
  })

  it('results screen with a live link shows Facebook, Copy link and Stop sharing', async () => {
    const { default: ResultsScreen } = await import('../src/components/ResultsScreen.jsx')
    const html = render(React.createElement(ResultsScreen, { result: { ...poisonRecipe(), id: 1789 }, savedRecipes: [], shareUrl: `https://old2new.app/recipe/${ID}`, onStopSharing() {}, onSave() {}, onStartOver() {}, onShoppingList() {} }))
    expect(html).toContain('Public link is on')
    expect(html).toContain('Stop sharing')
    expect(html).toContain('facebook.com/sharer/sharer.php?u=')
  })

  it('saved recipes: shared badge, and links shared without saving can be stopped', async () => {
    const { default: SavedRecipesScreen } = await import('../src/components/SavedRecipesScreen.jsx')
    const saved = { ...poisonRecipe(), id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', usageId: 'u-saved', is_shared: true }
    const html = render(React.createElement(SavedRecipesScreen, { recipes: [saved], shares: [{ id: ID, sourceKey: 'u:other', url: 'x', name: 'Loose Pozole' }], onView() {}, onDelete() {}, plan: 'free' }))
    expect(html).toContain('Shared')
    expect(html).toContain('Your shared links')
    expect(html).toContain('Loose Pozole')
    expect(html).toContain('Stop sharing')
  })
})
