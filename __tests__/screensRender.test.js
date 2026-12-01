// Renders every screen in English and Español (server-side, mocked data, no network).
// Catches ReferenceErrors / bad t() usage that a build can't, and checks that the
// Spanish render contains no stray English UI chrome for a few anchor strings.
import { describe, it, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from '../src/i18n/index.jsx'

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }
const noop = () => {}
const result = { id: 1, language: 'en', imagePrompt: 'x', originalName: 'Pozole', diets: ['GLP-1 Friendly'], appliedRestrictions: ['noPeanuts'],
  transformedRecipe: { name: 'Pozole', servings: 4, prepTime: '10 mins', cookTime: '30 mins', ingredients: [{ amount: '2 cups', item: 'hominy', note: '' }], instructions: ['Cook.'] },
  ingredientSwaps: [{ original: 'pork', swapped: 'chicken', reason: 'leaner' }], caloriesBefore: 500, caloriesAfter: 400,
  macros: { before: { protein: 20, carbs: 50, fat: 20, fiber: 3 }, after: { protein: 30, carbs: 40, fat: 10, fiber: 8 } },
  whyTheseSwaps: 'x', encouragement: 'x', shoppingList: { produce: ['onion'], protein: ['chicken'], dairy: [], pantry: ['hominy'], other: [] } }
const common = { onBack: noop, onClose: noop, onSignUp: noop, onLogin: noop, onComplete: noop, onUpgrade: noop, onViewReferences: noop, onStartOver: noop,
  onSave: noop, onShoppingList: noop, onShare: noop, onViewSaved: noop, onDelete: noop, onTransform: noop, onRecipeChange: noop, onDietToggle: noop, onHealthGoalChange: noop,
  user: { id: 'u', email: 'a@b.co' }, profile: {}, plan: 'free', swapUsage: { count: 0 }, savedRecipes: [], recipes: [result], selectedDiets: [], recipeInput: '', healthGoal: '',
  dietaryPreferences: {}, result, recipe: result, isTWA: false, products: [], isLoading: false, error: '' }

const screens = [
  ['SplashScreen', '../src/components/SplashScreen.jsx'],
  ['LoginScreen', '../src/components/LoginScreen.jsx'],
  ['SignUpScreen', '../src/components/SignUpScreen.jsx'],
  ['OnboardingScreen', '../src/components/OnboardingScreen.jsx'],
  ['ResetPasswordScreen', '../src/components/ResetPasswordScreen.jsx'],
  ['HomeScreen', '../src/components/HomeScreen.jsx'],
  ['ResultsScreen', '../src/components/ResultsScreen.jsx'],
  ['ShoppingListScreen', '../src/components/ShoppingListScreen.jsx'],
  ['SavedRecipesScreen', '../src/components/SavedRecipesScreen.jsx'],
  ['PricingScreen', '../src/components/PricingScreen.jsx'],
  ['AboutScreen', '../src/components/AboutScreen.jsx'],
  ['ReferencesScreen', '../src/components/ReferencesScreen.jsx'],
  ['WhatSoundsGoodScreen', '../src/components/WhatSoundsGoodScreen.jsx'],
  ['BottomNav', '../src/components/BottomNav.jsx'],
  ['DisclaimerPopup', '../src/components/DisclaimerPopup.jsx'],
  ['PaymentSuccessScreen', '../src/components/PaymentSuccessScreen.jsx'],
  ['PaymentCancelScreen', '../src/components/PaymentCancelScreen.jsx'],
  ['RecipeShareScreen', '../src/components/RecipeShareScreen.jsx'],
  ['ReportRecipeModal', '../src/components/ReportRecipeModal.jsx'],
  ['MarketingConsentBanner', '../src/components/MarketingConsentBanner.jsx'],
  ['AboutPage', '../src/components/AboutPage.jsx'],
  ['ContactPage', '../src/components/ContactPage.jsx'],
  ['BlogIndex', '../src/components/BlogIndex.jsx'],
  ['PublicRecipesIndex', '../src/components/PublicRecipesIndex.jsx'],
  ['ReferencesPage', '../src/components/ReferencesPage.jsx'],
]

describe.each(screens)('%s renders in both languages', (name, path) => {
  for (const lang of ['en', 'es']) {
    it(lang, async () => {
      const { default: C } = await import(path)
      const html = renderToStaticMarkup(React.createElement(I18nProvider, { initialLang: lang }, React.createElement(C, { ...common, screen: 'home' })))
      expect(html.length).toBeGreaterThan(50)
      expect(html).not.toMatch(/>(?:[a-z]+\.){1,3}[a-zA-Z0-9]+</) // no raw "ns.key" leaked into the page
    })
  }
})

describe('Spanish chrome', () => {
  const render = async (path, props, lang = 'es') => {
    const { default: C } = await import(path)
    return renderToStaticMarkup(React.createElement(I18nProvider, { initialLang: lang }, React.createElement(C, { ...common, ...props })))
  }
  it('Transform screen: label, example, switcher, no English-only field label', async () => {
    const html = await render('../src/components/HomeScreen.jsx', {})
    expect(html).toContain('Alergias, preferencias u objetivos')
    expect(html).toContain('Tengo alergia al cacahuate y quiero más fibra')
    expect(html).toContain('data-testid="lang-es"')
    expect(html).not.toContain('Transform My Recipe')
  })
  it('Results screen shows applied restrictions + non-guarantee notice in Spanish, English unchanged for old recipes', async () => {
    const es = await render('../src/components/ResultsScreen.jsx', {})
    expect(es).toMatch(/cacahuate|maní/i)
    expect(es).toMatch(/no está garantizada|no garantiza|garantiz/i)
    const old = await render('../src/components/ResultsScreen.jsx', { result: { ...result, appliedRestrictions: undefined } })
    expect(old).not.toMatch(/cacahuate/i)
  })
  it('Shopping list headings in Spanish', async () => {
    const html = await render('../src/components/ShoppingListScreen.jsx', {})
    expect(html).toMatch(/Frutas y verduras/)
  })
  it('Account screen has Idioma / Language', async () => {
    const html = await render('../src/components/AboutScreen.jsx', {})
    expect(html).toContain('Idioma / Language')
  })
})

describe('auth error localization', () => {
  it('maps WebKit "Load failed" and Chrome "Failed to fetch" to a Spanish network message; English stays as-is', async () => {
    const { localizeAuthError } = await import('../src/authState.js')
    const { translate } = await import('../src/i18n/index.jsx')
    const t = (k, v) => translate('es', k, v)
    for (const m of ['Load failed', 'Failed to fetch']) {
      const es = localizeAuthError(m, 'es', t)
      expect(es).not.toBe(m); expect(es).toMatch(/conexi/i)
      expect(localizeAuthError(m, 'en', (k, v) => translate('en', k, v))).toBe(m)
    }
  })
})
