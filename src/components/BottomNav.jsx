import { useI18n } from '../i18n/index.jsx'
import { PLAN_LIMITS } from '../planLimits.js'

const FREE_LIMIT = PLAN_LIMITS.free

const NAV_ITEMS = [
  { id: 'home',    labelKey: 'nav.home',    icon: '🏠', activeIcon: '🏡' },
  { id: 'saved',   labelKey: 'nav.saved',   icon: '🔖', activeIcon: '🔖' },
  { id: 'blog',    labelKey: 'nav.blog',    icon: '📰', activeIcon: '📰', href: '/blog' },
  { id: 'pricing', labelKey: 'nav.pricing', icon: '⭐', activeIcon: '⭐' },
  { id: 'about',   labelKey: 'nav.about',   icon: 'ℹ️', activeIcon: 'ℹ️' },
]

export default function BottomNav({ activeScreen, onNavigate, savedCount, plan, swapUsage, isTWA, showPricing }) {
  const { t } = useI18n()
  const activeBase = ['results', 'shopping'].includes(activeScreen) ? 'home' : activeScreen
  const swapsLeft = Math.max(0, FREE_LIMIT - (swapUsage?.count || 0))
  const atLimit = plan === 'free' && swapsLeft === 0
  // In the native/TWA app the Blog tab does a full WebView reload to /blog — a
  // standalone public marketing page (Sign In shown, no app chrome, and its
  // assets are stripped from the native bundle), which reads as a forced logout.
  // Pricing is likewise hidden natively (App Store rule 3.1.1). Both are web-only.
  // showPricing: the iOS app sells Plus/Premium through Apple In-App Purchase,
  // so its Pricing tab is back; Android (TWA) still has no in-app purchases.
  const pricingVisible = showPricing ?? !isTWA
  const visibleItems = NAV_ITEMS.filter(i => (i.id !== 'blog' || !isTWA) && (i.id !== 'pricing' || pricingVisible))

  return (
    <nav className="bottom-nav" role="navigation" aria-label={t('nav.main')}>
      {visibleItems.map(item => {
        const isActive = activeBase === item.id
        return (
          <button
            key={item.id}
            className={`nav-item ${isActive ? 'active' : ''}`}
            onClick={() => item.href ? (window.location.href = item.href) : onNavigate(item.id)}
            aria-label={t(item.labelKey)}
            aria-current={isActive ? 'page' : undefined}
          >
            <div className="nav-icon">
              <span style={{ fontSize: 22, filter: isActive ? 'none' : 'grayscale(60%)' }}>
                {isActive ? item.activeIcon : item.icon}
              </span>
              {item.id === 'saved' && savedCount > 0 && (
                <span className="nav-badge">{savedCount > 9 ? '9+' : savedCount}</span>
              )}
              {item.id === 'pricing' && atLimit && (
                <span className="nav-badge" style={{ background: 'var(--orange)' }}>!</span>
              )}
              {isActive && <div className="nav-active-dot" />}
            </div>
            <span className="nav-label">{t(item.labelKey)}</span>
          </button>
        )
      })}
    </nav>
  )
}
