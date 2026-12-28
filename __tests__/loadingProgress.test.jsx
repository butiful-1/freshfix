// Step-by-step transformation progress (1.2.0).
import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import LoadingProgress, { stepIndexAt, STEP_KEYS, STEP_MS, STILL_WORKING_MS } from '../src/components/shared/LoadingProgress.jsx'
import { I18nProvider } from '../src/i18n/index.jsx'

const render = (lang, servings) => renderToStaticMarkup(
  <I18nProvider initialLang={lang}><LoadingProgress servings={servings} onStartOver={() => {}} onCancel={() => {}} /></I18nProvider>
).replace(/<[^>]+>/g, ' ')

describe('LoadingProgress', () => {
  it('advances one step about every 8 seconds and stays on the last step', () => {
    expect(stepIndexAt(0)).toBe(0)
    expect(stepIndexAt(STEP_MS)).toBe(1)
    expect(stepIndexAt(STEP_MS * 3 + 100)).toBe(3)
    expect(stepIndexAt(10 * 60_000)).toBe(STEP_KEYS.length - 1)
    expect(STILL_WORKING_MS).toBe(60_000)
  })
  it('sets an honest expectation, names the servings, and offers a way back (no early Try Again)', () => {
    const t = render('en', 2)
    expect(t).toContain('Writing it for 2 servings')
    expect(t).toContain('usually takes about a minute')
    expect(t).toContain('Back to Recipe')
    expect(t).not.toContain('Start over')               // only after 60 seconds
    expect(t).not.toContain('Try Again')
    expect(render('en', 1)).toContain('Writing it for 1 serving')
    expect(render('es', 4)).toContain('Escribiéndola para 4 porciones')
  })
})
