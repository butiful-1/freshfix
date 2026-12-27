// old2newcookbook.com → old2new.app/cookbooks redirects (vercel.json).
// Every old2newcookbook.com URL found on 2026-12-26 in Blotato DM buttons,
// scheduled posts and Old2New marketing files must land on a live page.
// Matching follows Vercel's rules: first matching redirect wins, `has.host`
// is a full-match regex, and `/:path*` needs at least one path segment: on the
// live site (2026-12-27) it did NOT match the bare "/", so "/" needs its own rule.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VISIBLE_COOKBOOKS, COOKBOOKS } from '../src/data/cookbooks.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { redirects } = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))

function sourceRegex(src) {
  if (src.endsWith('/:path*')) return new RegExp(`^${src.slice(0, -7).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/.+$`)
  return new RegExp(`^${src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?$`)
}
function resolve(host, path) {
  for (const r of redirects) {
    const hostRule = (r.has || []).find(h => h.type === 'host')
    if (hostRule && !new RegExp(`^(?:${hostRule.value})$`).test(host)) continue
    if (!hostRule && host !== 'old2new.app') continue
    if (sourceRegex(r.source).test(path)) return r
  }
  return null
}

const LIVE_URLS = [
  ['/', 'https://old2new.app/cookbooks'],
  ['/products/', 'https://old2new.app/cookbooks'],
  ['/products/comfort-food-made-new-50-recipe-digital-cookbook', 'https://old2new.app/cookbooks/comfort-food-made-new'],
  ['/products/high-protein-made-simple-50-recipe-digital-cookbook', 'https://old2new.app/cookbooks/high-protein-made-simple'],
  ['/products/diabetic-friendly-favorites-50-recipe-digital-cookbook', 'https://old2new.app/cookbooks/diabetic-friendly-favorites'],
  ['/products/glp-1-friendly-favorites-50-recipe-digital-cookbook', 'https://old2new.app/cookbooks/glp-1-friendly-favorites'],
  ['/products/mediterranean-made-easy-50-recipe-digital-cookbook', 'https://old2new.app/cookbooks/mediterranean-made-easy'],
  // Other Shopify pages people may have bookmarked.
  ['/collections/all', 'https://old2new.app/cookbooks'],
  ['/products/extra-long-silver-oven-mitts', 'https://old2new.app/cookbooks'],
  ['/pages/faq', 'https://old2new.app/cookbooks'],
  ['/cart', 'https://old2new.app/cookbooks'],
]

describe('old2newcookbook.com redirects', () => {
  for (const host of ['old2newcookbook.com', 'www.old2newcookbook.com']) {
    it.each(LIVE_URLS)(`${host}%s → %s (permanent)`, (path, dest) => {
      const r = resolve(host, path)
      expect(r?.destination).toBe(dest)
      expect(r.permanent).toBe(true)
    })
  }
  it('every cookbook Shopify product handle has its own redirect to a visible book page', () => {
    for (const b of COOKBOOKS) {
      const r = resolve('old2newcookbook.com', `/products/${b.shopifyHandle}`)
      expect(r.destination).toBe(`https://old2new.app/cookbooks/${b.slug}`)
      expect(VISIBLE_COOKBOOKS.map(v => v.slug)).toContain(b.slug)
    }
  })
  it('does not redirect anything on old2new.app itself', () => {
    for (const p of ['/', '/cookbooks', '/products/x', '/recipes']) expect(resolve('old2new.app', p)).toBeNull()
  })
  it('lookalike hosts are not matched', () => {
    expect(resolve('old2newcookbook.com.evil.example', '/')).toBeNull()
    expect(resolve('xold2newcookbook.com', '/')).toBeNull()
  })
})
