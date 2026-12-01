import { describe, it, expect } from 'vitest'
import { buildShoppingListText, buildShoppingListShareText, buildShoppingListHtml } from '../src/shoppingListText.js'

const result = {
  transformedRecipe: { name: 'Lentil Soup' },
  shoppingList: { produce: ['2 carrots'], protein: [], dairy: ['1 cup yogurt'], pantry: ['lentils'], other: ['salt'] },
}

describe('shopping list text', () => {
  it('English output is unchanged', () => {
    const t = buildShoppingListText(result, 'en')
    expect(t).toBe([
      '🛒 Shopping List — Lentil Soup\n', 'Produce:', '  • 2 carrots', '',
      'Dairy:', '  • 1 cup yogurt', '', 'Pantry & Dry Goods:', '  • lentils', '',
      'Other:', '  • salt', '', 'Made with Old2New · Not medical advice.',
    ].join('\n'))
    expect(buildShoppingListShareText(result, 'en')).toContain('🛒 Lentil Soup — Shopping List')
  })
  it('Spanish translates headings but not items', () => {
    const t = buildShoppingListText(result, 'es')
    expect(t).toContain('Lista de compras — Lentil Soup')
    expect(t).toContain('Frutas y verduras:')
    expect(t).toContain('Lácteos:')
    expect(t).toContain('Despensa y productos secos:')
    expect(t).toContain('  • 2 carrots')
    expect(t).not.toContain('Produce')
    expect(buildShoppingListShareText(result, 'es')).toContain('Lácteos: 1 cup yogurt')
    const h = buildShoppingListHtml(result, 'es')
    expect(h).toContain('<h2>Otros</h2>')
    expect(h).toContain('<li>lentils</li>')
  })
})
