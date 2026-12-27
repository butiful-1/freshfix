import { useState } from 'react'
import { useI18n } from '../i18n/index.jsx'
import { categoryLabel, buildShoppingListText, buildShoppingListShareText, servingsLine } from '../shoppingListText.js'

const CATEGORY_ICONS = {
  produce: '🥦',
  protein: '🍗',
  dairy: '🧀',
  pantry: '🫙',
  other: '🛒',
}

export default function ShoppingListScreen({ result, onBack }) {
  const { t, lang } = useI18n()
  const [checked, setChecked] = useState({})
  const [copied, setCopied] = useState(false)

  if (!result?.shoppingList) return null

  const { shoppingList, transformedRecipe } = result
  const categories = Object.entries(shoppingList).filter(([, items]) => items?.length > 0)

  const toggleItem = (key) =>
    setChecked(prev => ({ ...prev, [key]: !prev[key] }))

  const totalItems = categories.reduce((sum, [, items]) => sum + items.length, 0)
  const checkedCount = Object.values(checked).filter(Boolean).length

  const handlePrint = () => window.print()

  const handleCopy = async () => {
    await navigator.clipboard.writeText(buildShoppingListText(result, lang))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleShare = async () => {
    const text = buildShoppingListShareText(result, lang)
    if (navigator.share) {
      try { await navigator.share({ title: t('shopping.shareTitle'), text }) } catch {}
    } else {
      handleCopy()
    }
  }

  return (
    <div className="animate-in">
      <div className="screen-header">
        <button className="back-btn" onClick={onBack} aria-label={t('shopping.backAria')}>←</button>
        <h1>{t('shopping.title')}</h1>
        <button className="btn-icon btn" onClick={handleShare} style={{ background: 'transparent', fontSize: 18 }} title={t('shopping.share')}>
          ↑
        </button>
      </div>

      {/* Progress */}
      <div style={{ padding: '12px 16px', background: 'var(--gray-50)', borderBottom: '1px solid var(--gray-200)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
            {transformedRecipe?.name || t('shopping.title')}
            {servingsLine(result, lang) && (
              <span data-testid="shopping-servings" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-muted)', marginTop: 2 }}>
                {servingsLine(result, lang)}
              </span>
            )}
          </span>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {t('shopping.progress', { checked: checkedCount, total: totalItems })}
          </span>
        </div>
        <div style={{ height: 6, background: 'var(--gray-200)', borderRadius: 3, overflow: 'hidden' }}>
          <div style={{
            height: '100%', background: 'var(--green)', borderRadius: 3,
            width: `${totalItems > 0 ? (checkedCount / totalItems) * 100 : 0}%`,
            transition: 'width 0.3s ease'
          }} />
        </div>
      </div>

      {/* Categories */}
      {categories.map(([category, items]) => (
        <div key={category} className="category-section">
          <div className="category-title">
            <span>{CATEGORY_ICONS[category] || '🛒'}</span>
            {categoryLabel(category, lang)}
            <span style={{ marginLeft: 'auto', fontWeight: 400, letterSpacing: 0 }}>{t(items.length === 1 ? 'shopping.itemsCountOne' : 'shopping.itemsCount', { count: items.length })}</span>
          </div>
          <div className="card">
            {items.map((item, i) => {
              const key = `${category}-${i}`
              const done = !!checked[key]
              return (
                <div
                  key={key}
                  className={`shopping-item ${done ? 'done' : ''}`}
                  onClick={() => toggleItem(key)}
                  role="checkbox"
                  aria-checked={done}
                  tabIndex={0}
                  onKeyDown={e => e.key === ' ' && toggleItem(key)}
                >
                  <div className={`checkbox-circle ${done ? 'checked' : ''}`}>
                    {done && <span style={{ color: 'white', fontSize: 13, fontWeight: 700 }}>✓</span>}
                  </div>
                  <span className="shopping-text">{item}</span>
                </div>
              )
            })}
          </div>
        </div>
      ))}

      {/* Actions */}
      <div style={{ padding: '0 16px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="btn-row">
          <button className="btn btn-secondary" onClick={handleCopy}>
            {copied ? t('shopping.copied') : t('shopping.copyList')}
          </button>
          <button className="btn btn-secondary" onClick={handlePrint}>
            {t('shopping.print')}
          </button>
        </div>
        <button
          className="btn btn-ghost"
          onClick={() => setChecked({})}
          disabled={checkedCount === 0}
        >
          {t('shopping.clearChecks')}
        </button>
      </div>

      <div className="footer-disclaimer">
        <p>{t('shopping.disclaimer')}</p>
      </div>
    </div>
  )
}
