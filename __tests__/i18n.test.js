// Translation gate: en/es must have identical keys, no empty strings, matching
// {placeholders}, and every static t('key') used in src/ must exist.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { MESSAGES, translate } from '../src/i18n/index.jsx'

const en = MESSAGES.en, es = MESSAGES.es
const placeholders = s => (String(s).match(/\{\w+\}/g) || []).sort().join(',')

describe('i18n catalogs', () => {
  it('en and es have exactly the same keys', () => {
    const onlyEn = Object.keys(en).filter(k => !(k in es))
    const onlyEs = Object.keys(es).filter(k => !(k in en))
    expect({ onlyEn, onlyEs }).toEqual({ onlyEn: [], onlyEs: [] })
  })
  it('no empty strings and placeholders match', () => {
    const bad = []
    for (const k of Object.keys(en)) {
      if (!String(en[k]).trim() || !String(es[k] ?? '').trim()) bad.push(`${k}: empty`)
      else if (placeholders(en[k]) !== placeholders(es[k])) bad.push(`${k}: placeholders differ`)
    }
    expect(bad).toEqual([])
  })
  it('Spanish is actually Spanish for the key welcome buttons', () => {
    expect(translate('es', 'welcome.createAccount')).toBe('Crear cuenta')
    expect(translate('es', 'welcome.signIn')).toBe('Iniciar sesión')
    expect(translate('en', 'welcome.createAccount')).toBe('Create Account')
  })
  it('every static t(\'key\') used in src/ exists in both languages', () => {
    const missing = []
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name)
      if (f.isDirectory()) { if (f.name !== 'i18n') walk(p) } else if (/\.(jsx?|mjs)$/.test(f.name)) scan(p)
    } }
    const scan = (p) => {
      const src = fs.readFileSync(p, 'utf8')
      for (const m of src.matchAll(/(?<![\w.])t\(\s*'([a-zA-Z0-9_.]+)'/g)) {
        if (!(m[1] in en) || !(m[1] in es)) missing.push(`${p}: ${m[1]}`)
      }
    }
    walk(path.join(process.cwd(), 'src'))
    expect(missing).toEqual([])
  })
})
