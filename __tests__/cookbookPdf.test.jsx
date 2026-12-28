// Personal cookbook PDF (1.2.0): every cover design renders, the two-pass
// layout gives the table of contents real page numbers, the optional
// dedication and photo work, and the sources/disclaimer page is kept.
import { describe, it, expect } from 'vitest'
import React from 'react'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToBuffer } from '@react-pdf/renderer'
import CookbookPDF, { TEMPLATE_IDS } from '../src/components/CookbookPDF.jsx'
import { scaledSize, recipeKey } from '../src/cookbook/cookbookImages.js'
import { en } from '../src/i18n/messages/index.js'
import { es } from '../src/i18n/messages/index.js'

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
// COOKBOOK_PHOTO=<path to a .jpg> renders a real photo (cover and recipe images) for a visual check.
const PNG = process.env.COOKBOOK_PHOTO
  ? `data:image/jpeg;base64,${readFileSync(process.env.COOKBOOK_PHOTO).toString('base64')}`
  : TINY_PNG
const OUT = process.env.COOKBOOK_PDF_OUT // set to a folder to keep the PDFs for a visual check

function recipe(i, steps = 6) {
  return {
    id: `r${i}`,
    originalName: `Original ${i}`,
    imageUrl: 'https://example.invalid/x.png',
    diets: ['High Protein'],
    caloriesAfter: 410 + i,
    macros: { after: { protein: 32, carbs: 30, fat: 14, fiber: 6 } },
    transformedRecipe: {
      name: `Lighter Chicken Pot Pie ${i}`,
      servings: i % 2 ? 2 : 4,
      prepTime: '15 min',
      cookTime: '35 min',
      ingredients: Array.from({ length: 10 }, (_, k) => ({ amount: `${k + 1} cup`, item: `ingredient ${k + 1}`, note: k === 2 ? 'or similar' : '' })),
      instructions: Array.from({ length: steps }, (_, k) => `Step ${k + 1}: cook gently and stir, tasting as you go so the flavor stays just right.`),
    },
  }
}

async function layout(props) {
  const pages = {}
  const record = (key, page) => { if (!pages[key] || page < pages[key]) pages[key] = page }
  await renderToBuffer(<CookbookPDF {...props} onRecipePage={record} />)
  const buf = await renderToBuffer(<CookbookPDF {...props} tocPages={{ ...pages }} />)
  return { pages, buf }
}

describe('personal cookbook PDF', () => {
  const recipes = [recipe(1), recipe(2, 22), recipe(3)]   // recipe 2 runs over two pages
  const images = Object.fromEntries(recipes.map((r, i) => [recipeKey(r, i), PNG]))

  it('renders all three cover designs with title, author, photo and food images', async () => {
    for (const template of TEMPLATE_IDS) {
      const { buf } = await layout({ recipes, generatedDate: 'December 2026', lang: 'en', images,
        options: { template, title: 'Our Family Cookbook', author: 'Grandma Rose', dedication: '', photo: PNG } })
      expect(buf.subarray(0, 5).toString()).toBe('%PDF-')
      expect(buf.length).toBeGreaterThan(5000)
      if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, `cookbook-${template}.pdf`), buf) }
    }
  }, 60000)

  it('the table of contents gets real page numbers: cover, contents, then recipes in order', async () => {
    const { pages } = await layout({ recipes, generatedDate: 'x', lang: 'en', images, options: { template: 'fresh' } })
    expect(pages).toEqual({ r1: 3, r2: 4, r3: 6 })          // recipe 2 takes pages 4–5
  }, 60000)

  it('an optional dedication adds one page before the contents', async () => {
    const { pages, buf } = await layout({ recipes, generatedDate: 'x', lang: 'es', images,
      options: { template: 'heirloom', title: 'Recetas de la abuela', author: 'Rosa', dedication: 'Para mis nietos, con cariño.' } })
    expect(pages).toEqual({ r1: 4, r2: 5, r3: 7 })
    if (OUT) writeFileSync(join(OUT, 'cookbook-heirloom-es-dedication.pdf'), buf)
  }, 60000)

  it('works without photos or options (older saved recipes, no images)', async () => {
    const { pages } = await layout({ recipes: [{ id: 'old', transformedRecipe: { name: 'Old recipe', ingredients: [], instructions: ['Mix.'] } }], generatedDate: 'x', lang: 'en' })
    expect(pages).toEqual({ old: 3 })
  }, 60000)

  it('image sizing never enlarges and keeps the aspect ratio', () => {
    expect(scaledSize(1024, 1024, 900)).toEqual({ width: 900, height: 900 })
    expect(scaledSize(4032, 3024, 1400)).toEqual({ width: 1400, height: 1050 })
    expect(scaledSize(600, 400, 900)).toEqual({ width: 600, height: 400 })
  })

  it('English and Spanish have the same cookbook keys', () => {
    const keys = (cat) => Object.keys(cat).filter(k => k.startsWith('keepsake.') || k.startsWith('loading.')).sort()
    expect(keys(es)).toEqual(keys(en))
    expect(keys(en).length).toBeGreaterThan(40)
  })
})
