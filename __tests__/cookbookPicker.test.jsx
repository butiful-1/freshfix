// Cookbook recipe picker, progress and the safer iPhone save (1.2.1).
import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CookbookOptionsSheet from '../src/components/CookbookOptionsSheet.jsx'
import { I18nProvider } from '../src/i18n/index.jsx'
import { pickerEntries, filterEntries, chooseRecipes, setMany, normalizeText } from '../src/cookbook/recipePicker.js'
import { writePdfInChunks, withStallGuard, blobToBase64, SAVE_CHUNK_BYTES } from '../src/cookbook/saveCookbook.js'

const R = (id, name) => ({ id, transformedRecipe: { name }, originalName: `orig ${id}` })
const recipes = [R(1, 'Pozole Rojo'), R(2, 'Café Con Leche Cake'), R(3, 'Chicken Pot Pie'), R(4, 'High-Protein Egg Muffins'), R(5, 'Pot Roast')]

const render = (lang, props = {}) => renderToStaticMarkup(
  <I18nProvider initialLang={lang}><CookbookOptionsSheet recipes={recipes} onMake={() => {}} onClose={() => {}} {...props} /></I18nProvider>
)
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

describe('picking recipes for the cookbook', () => {
  it('starts with every recipe chosen and shows a big count, Select All / Deselect All, search and one checkbox per recipe', () => {
    const html = render('en')
    const t = text(html)
    expect(t).toContain('5 of 5 recipes selected')
    expect(t).toContain('Select All')
    expect(t).toContain('Deselect All')
    expect(t).toContain('Search saved recipes')
    expect(t).toContain('Make My Cookbook (5 recipes)')
    expect((html.match(/data-testid="keepsake-row"/g) || []).length).toBe(5)
    expect((html.match(/type="checkbox"/g) || []).length).toBe(5)
    expect((html.match(/type="checkbox"[^>]*checked/g) || []).length).toBe(5)
    for (const name of ['Pozole Rojo', 'Café Con Leche Cake', 'Pot Roast']) expect(t).toContain(name)
  })
  it('keeps the covers, title, author, dedication and cover photo choices', () => {
    const t = text(render('en'))
    for (const s of ['Family Heirloom', 'Fresh & Balanced', 'Country Kitchen', 'Cookbook title', "Author's name", 'Dedication (optional)', 'Cover photo (optional)']) expect(t).toContain(s)
  })
  it('is fully in Spanish too', () => {
    const t = text(render('es'))
    expect(t).toContain('5 de 5 recetas seleccionadas')
    expect(t).toContain('Seleccionar todas')
    expect(t).toContain('Quitar todas')
    expect(t).toContain('Buscar recetas guardadas')
    expect(t).toContain('Crear mi recetario (5 recetas)')
  })
  it('shows visible progress while it works, and a readable error (with Try Again) when it fails', () => {
    const working = render('en', { busy: true, progress: { stage: 'images', done: 12, total: 120 } })
    expect(text(working)).toContain('Preparing photos… 12 of 120')
    expect(working).toContain('data-testid="keepsake-progress"')
    expect(text(working)).toContain('keep this screen open')
    const saving = text(render('en', { busy: true, progress: { stage: 'saving' } }))
    expect(saving).toContain('Saving your cookbook')
    const failed = render('en', { error: "We couldn't finish your cookbook. Please try again, or choose fewer recipes." })
    expect(text(failed)).toContain('choose fewer recipes')
    expect(text(failed)).toContain('Try Again')
    expect(failed).toContain('data-testid="keepsake-error"')
  })
  it('uses large controls (at least 48 px tall, 28 px checkboxes)', () => {
    const html = render('en')
    expect(html).toMatch(/min-height:5[2-9]px[^"]*font-size:17px/)       // Select All / Deselect All
    expect(html).toMatch(/width:30px;height:30px/)                        // checkboxes
    expect(html).toMatch(/min-height:60px/)                               // recipe rows
  })
})

describe('recipe picker rules', () => {
  const entries = pickerEntries(recipes)
  it('finds recipes by name, ignoring case and accents, and every typed word must match', () => {
    expect(normalizeText('Café')).toBe('cafe')
    expect(filterEntries(entries, 'pozole').map(e => e.title)).toEqual(['Pozole Rojo'])
    expect(filterEntries(entries, 'CAFE').map(e => e.title)).toEqual(['Café Con Leche Cake'])
    expect(filterEntries(entries, 'pot').map(e => e.title)).toEqual(['Chicken Pot Pie', 'Pot Roast'])
    expect(filterEntries(entries, 'pot pie').map(e => e.title)).toEqual(['Chicken Pot Pie'])
    expect(filterEntries(entries, 'zzz')).toEqual([])
    expect(filterEntries(entries, '   ')).toHaveLength(5)
  })
  it('Select All / Deselect All act on what is showing, and the cookbook uses only the chosen recipes in saved order', () => {
    let sel = new Set(entries.map(e => e.key))
    sel = setMany(sel, entries.map(e => e.key), false)
    expect(sel.size).toBe(0)
    const shown = filterEntries(entries, 'pot')
    sel = setMany(sel, shown.map(e => e.key), true)
    expect(chooseRecipes(recipes, sel).map(r => r.id)).toEqual([3, 5])
    sel = setMany(sel, ['1'], true)
    expect(chooseRecipes(recipes, sel).map(r => r.id)).toEqual([1, 3, 5])
    expect(chooseRecipes(recipes, new Set())).toEqual([])
  })
  it('copes with recipes that have no id and with an empty list', () => {
    const noId = [{ transformedRecipe: { name: 'A' } }, { transformedRecipe: { name: 'B' } }]
    const e = pickerEntries(noId)
    expect(new Set(e.map(x => x.key)).size).toBe(2)
    expect(chooseRecipes(noId, new Set([e[1].key]))).toEqual([noId[1]])
    expect(pickerEntries([])).toEqual([])
  })
  it('handles 120 recipes', () => {
    const big = Array.from({ length: 120 }, (_, i) => R(1000 + i, `Recipe ${i}`))
    const e = pickerEntries(big)
    expect(chooseRecipes(big, new Set(e.map(x => x.key)))).toHaveLength(120)
    expect(filterEntries(e, 'recipe 11')).toHaveLength(11)       // 11, 110–119
  })
})

describe('saving the PDF on the iPhone without one giant message', () => {
  it('writes in small pieces that rebuild the exact file', async () => {
    const bytes = new Uint8Array(2 * 1024 * 1024 + 123)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) & 255
    const blob = new Blob([bytes])
    const calls = []
    const files = {}
    const fs = {
      deleteFile: async () => { throw new Error('missing') },
      writeFile: async ({ path, data }) => { calls.push(['write', data.length]); files[path] = [data]; return { uri: `file:///cache/${path}` } },
      appendFile: async ({ path, data }) => { calls.push(['append', data.length]); files[path].push(data) },
      getUri: async ({ path }) => ({ uri: `file:///cache/${path}` }),
    }
    const progress = []
    const uri = await writePdfInChunks(blob, { fs, directory: 'CACHE', onProgress: p => progress.push(p) })
    expect(uri).toBe('file:///cache/my-old2new-cookbook.pdf')
    expect(calls[0][0]).toBe('write')
    expect(calls.slice(1).every(c => c[0] === 'append')).toBe(true)
    expect(calls.length).toBe(Math.ceil(bytes.length / SAVE_CHUNK_BYTES))
    expect(Math.max(...calls.map(c => c[1]))).toBeLessThanOrEqual(Math.ceil(SAVE_CHUNK_BYTES / 3) * 4)   // never one huge message
    const rebuilt = Buffer.concat(files['my-old2new-cookbook.pdf'].map(d => Buffer.from(d, 'base64')))
    expect(rebuilt.equals(Buffer.from(bytes))).toBe(true)
    expect(progress.at(-1)).toBe(1)
    expect(await blobToBase64(new Blob(['abc']))).toBe('YWJj')
  })
  it('the stall guard lets finished work through and fails quiet work with "stalled"', async () => {
    await expect(withStallGuard(async touch => { touch(); return 'ok' })).resolves.toBe('ok')
    await expect(withStallGuard(async () => { throw new Error('boom') })).rejects.toThrow('boom')
    await expect(withStallGuard(() => new Promise(() => {}), { quietMs: 30, tickMs: 10 })).rejects.toThrow('stalled')
    // Steady progress keeps it alive past the quiet limit.
    const t0 = Date.now()
    await expect(withStallGuard(async touch => { for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 20)); touch() } return 'done' }, { quietMs: 60, tickMs: 10 })).resolves.toBe('done')
    expect(Date.now() - t0).toBeGreaterThanOrEqual(100)
  })
})
