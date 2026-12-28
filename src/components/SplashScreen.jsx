import { useCallback, useEffect, useRef, useState } from 'react'
import { startGoogleSignIn } from '../authRedirect'
import { PUBLIC_RECIPES } from '../data/publicRecipes'
import RecipeQuickViewModal from './RecipeQuickViewModal'
import Old2NewCTA from './Old2NewCTA'
import WelcomePanel from './WelcomePanel'
import { useI18n } from '../i18n/index.jsx'

// ── Brand tokens ──────────────────────────────────────────────────────────────
const G   = '#22C55E'
const GD  = '#16A34A'
const T   = '#111827'
const TM  = '#6B7280'
const CRM = '#F8F3EB'   // warm linen
const IPH = '#E8E3DA'   // image placeholder neutral
const SF  = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const SRF = 'Georgia, "Times New Roman", serif'

const STEPS = [
  { num: 1, title: 'Transform a Recipe',    desc: 'Paste a recipe or simply type the meal you love.',                                                                          file: 'app-step-1.jpg' },
  { num: 2, title: 'See Your New Recipe',   desc: 'Old2New instantly creates a healthier version while keeping the flavors you love.',                                         file: 'app-step-2.jpg' },
  { num: 3, title: 'Compare the Nutrition', desc: 'See calories, protein, carbs, fat and fiber before and after your transformation.',                                         file: 'app-step-3.jpg' },
  { num: 4, title: 'Save Your Favorites',   desc: 'Build your own collection of healthier recipes and return to them anytime.',                                                file: 'app-step-4.jpg' },
]

// ── Food showcase (homepage, below "Old Favorites") ──────────────────────────
// Real dish photography, approved for use. Deliberately distinct from the four
// "Old Favorites" hero images above so nothing repeats on the page — the panna
// cotta photo is the actual hero image from a real Old2New transformation
// (Supabase-hosted); the flatbread and banana ice cream photos are professional
// food photography from the approved content library that isn't tied to a
// specific saved transformation, used here as pure visual showcase — not
// attributed to any customer or claimed as a specific saved recipe.
const FOOD_SHOWCASE = [
  { src: '/images/showcase-chicken-flatbread.png', altKey: 'landing.showcase.alt1' },
  { src: 'https://hjtwpyauadgfhdurbmdr.supabase.co/storage/v1/object/public/recipe-images/a728fc9b-41ac-4b91-949d-47793e25bd3c.png', altKey: 'landing.showcase.alt2' },
  { src: '/images/showcase-banana-ice-cream.png', altKey: 'landing.showcase.alt3' },
]

const TRUST = [
  { title: 'landing.trust.1.title', paragraphs: ['landing.trust.1.p1', 'landing.trust.1.p2'] },
  { title: 'landing.trust.2.title', paragraphs: ['landing.trust.2.p1', 'landing.trust.2.p2'] },
  { title: 'landing.trust.3.title', paragraphs: ['landing.trust.3.p1', 'landing.trust.3.p2'] },
]

// ── Social links ─────────────────────────────────────────────────────────────
const SOCIALS_LIVE = true
const SOCIALS = [
  {
    label: 'TikTok',
    href: 'https://www.tiktok.com/@old2new6',
    icon: (
      <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V9.21a8.16 8.16 0 004.78 1.52V7.27a4.85 4.85 0 01-1.01-.58z" />
      </svg>
    ),
  },
  {
    label: 'Instagram',
    href: 'https://www.instagram.com/old2newhealthyrecipes/',
    icon: (
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" />
        <path d="M16 11.37A4 4 0 1112.63 8 4 4 0 0116 11.37z" />
        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
      </svg>
    ),
  },
  {
    label: 'Facebook',
    href: 'https://www.facebook.com/Old2NewHealthyRecipes',
    icon: (
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" />
      </svg>
    ),
  },
  {
    label: 'Pinterest',
    href: 'https://www.pinterest.com/Old2Newrecipes',
    icon: (
      <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 0C5.373 0 0 5.373 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 01.083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.632-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146 1.124.347 2.317.535 3.554.535 6.627 0 12-5.373 12-12S18.627 0 12 0z" />
      </svg>
    ),
  },
]

const FAQ = [
  { id: 1, q: 'landing.faq.q1', a: 'landing.faq.a1' },
  { id: 2, q: 'landing.faq.q2', a: 'landing.faq.a2' },
  { id: 3, q: 'landing.faq.q3', a: 'landing.faq.a3' },
  { id: 4, q: 'landing.faq.q4', a: 'landing.faq.a4' },
  { id: 5, q: 'landing.faq.q5', a: 'landing.faq.a5', aApp: 'landing.faq.a5app' },
]

// ── Neutral image placeholder ─────────────────────────────────────────────────
// Replace <ImgPh> with <img src={`/images/${file}`} ... /> when photos are ready
function ImgPh({ file, className, style }) {
  return (
    <div
      className={className}
      aria-hidden="true"
      style={{
        background: IPH,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        ...style,
      }}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" style={{ opacity: 0.22 }}>
        <rect x="3" y="3" width="18" height="18" rx="2" stroke="#5C4D3A" strokeWidth="1.4" />
        <circle cx="8.5" cy="8.5" r="1.5" fill="#5C4D3A" />
        <path d="M3 16l5-5 4 4 3-3 6 6" stroke="#5C4D3A" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span style={{ fontSize: 13, color: '#B8AFA3', letterSpacing: 1.8, textTransform: 'uppercase', fontFamily: SF }}>
        {file}
      </span>
    </div>
  )
}

// ── Editorial background texture ──────────────────────────────────────────────
// Layers a blurred, desaturated food photo behind a warm semi-transparent overlay.
// Sections show warm base color until the matching /images/bg-*.jpg is dropped in.
function BgTex({ file, blur = 1, pos = 'center', size = 'cover' }) {
  return (
    <div aria-hidden="true" style={{
      position: 'absolute', inset: 0, zIndex: 0,
      backgroundImage: `url(/images/${file})`,
      backgroundSize: size,
      backgroundPosition: pos,
      filter: `blur(${blur}px) saturate(0.85) brightness(0.95)`,
      transform: 'scale(1.06)',
      pointerEvents: 'none',
    }} />
  )
}

// ── FAQ accordion ─────────────────────────────────────────────────────────────
function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ borderBottom: '1px solid #E8E4DE' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', background: 'none', border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '22px 0', cursor: 'pointer', textAlign: 'left', gap: 16,
          fontFamily: SF,
        }}
      >
        <span style={{ fontSize: 16, fontWeight: 600, color: T, lineHeight: 1.4, fontFamily: SF }}>{q}</span>
        <span style={{
          fontSize: 20, color: GD, flexShrink: 0, display: 'inline-block',
          transform: open ? 'rotate(45deg)' : 'none',
          transition: 'transform 0.2s ease',
          fontFamily: SF,
        }}>+</span>
      </button>
      {open && (
        <p style={{ fontSize: 17, color: TM, lineHeight: 1.8, paddingBottom: 22, marginTop: -4, fontFamily: SF }}>
          {a}
        </p>
      )}
    </div>
  )
}

// ── Fade-in on scroll ─────────────────────────────────────────────────────────
function FadeIn({ children, style, className, delay = 0 }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setVisible(true); obs.disconnect() }
    }, { threshold: 0.08 })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'none' : 'translateY(22px)',
        transition: `opacity 0.6s ease ${delay}s, transform 0.6s ease ${delay}s`,
        ...style,
      }}
    >
      {children}
    </div>
  )
}

// ── Google SVG ────────────────────────────────────────────────────────────────
function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
export default function SplashScreen({ onSignUp, onLogin, isTWA }) {
  const { t } = useI18n()
  const [navScrolled, setNavScrolled] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const recipesRef = useRef(null)
  const howRef     = useRef(null)
  const faqRef     = useRef(null)

  // Recipe "quick view" modal — clicking a showcase recipe opens this instead
  // of navigating to /recipes/:slug, so the visitor never leaves the homepage
  // and (if signed in) is never pulled into the app. The URL bar is still
  // updated via pushState (no reload, no re-mount) purely so the address is
  // shareable; visiting that URL fresh loads the existing standalone
  // /recipes/:slug page (PublicRecipePage.jsx, unchanged) — same content,
  // different chrome. See openQuickView/closeQuickView below.
  const [quickViewSlug, setQuickViewSlug] = useState(null)
  const quickViewRecipe = quickViewSlug ? PUBLIC_RECIPES.find(r => r.slug === quickViewSlug) : null

  const openQuickView = (slug) => {
    setQuickViewSlug(slug)
    window.history.pushState({ recipeQuickView: slug }, '', `/recipes/${slug}`)
  }
  // Stable identity (useCallback) so RecipeQuickViewModal's focus/scroll-lock
  // effect — which depends on this — doesn't re-run and steal focus back to
  // the page on every unrelated SplashScreen re-render (e.g. scroll-driven
  // navScrolled updates) while the modal is open.
  const closeQuickView = useCallback(() => {
    setQuickViewSlug(null)
    if (window.location.pathname.startsWith('/recipes/')) {
      window.history.pushState({}, '', '/')
    }
  }, [])

  // Keeps the modal in sync with the browser's own back/forward buttons
  // (e.g. user opens a recipe, hits Back — modal should close, not the page).
  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname
      setQuickViewSlug(p.startsWith('/recipes/') ? p.split('/recipes/')[1]?.split('?')[0] || null : null)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const fn = () => setNavScrolled(window.scrollY > 24)
    window.addEventListener('scroll', fn, { passive: true })
    return () => window.removeEventListener('scroll', fn)
  }, [])

  useEffect(() => {
    const fn = () => { if (window.innerWidth >= 680) setMobileMenuOpen(false) }
    window.addEventListener('resize', fn)
    return () => window.removeEventListener('resize', fn)
  }, [])

  const scrollTo = (ref) => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  // Closes the mobile dropdown first and waits for that layout shift to paint
  // before computing the scroll target — otherwise scrollIntoView measures the
  // section position while the 211px-tall menu is still open, then overshoots
  // by that same amount once the menu collapses out from under it.
  const closeMenuAndScrollTo = (ref) => {
    setMobileMenuOpen(false)
    requestAnimationFrame(() => requestAnimationFrame(() => scrollTo(ref)))
  }

  function handleGoogleSignIn() {
    setGoogleLoading(true)
    startGoogleSignIn().catch(err => {
      console.error('[Old2New] Google OAuth error:', err)
      setGoogleLoading(false)
    })
  }

  return (
    <div style={{ background: 'white', minHeight: '100vh', fontFamily: SF, overflowX: 'hidden' }}>

      {/* ── NAVIGATION ──────────────────────────────────────────────────── */}
      <nav style={{
        position: 'sticky', top: 0, zIndex: 100,
        paddingTop: 'env(safe-area-inset-top, 0px)',
        background: navScrolled ? 'rgba(255,255,255,0.96)' : 'white',
        backdropFilter: navScrolled ? 'blur(12px)' : 'none',
        WebkitBackdropFilter: navScrolled ? 'blur(12px)' : 'none',
        borderBottom: '1px solid #EDE8E1',
        boxShadow: navScrolled ? '0 1px 16px rgba(0,0,0,0.05)' : 'none',
        transition: 'box-shadow 0.3s, background 0.3s',
      }}>
        <div style={{
          maxWidth: 1320, margin: '0 auto', padding: '0 40px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 68,
        }}>

          {/* Logo */}
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label={t('landing.nav.logoLabel')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 9 }}
          >
            <div style={{ width: 34, height: 34, borderRadius: 8, background: G, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>🌿</div>
            <span style={{ fontSize: 19, fontWeight: 700, color: T, letterSpacing: -0.5, fontFamily: SF }}>
              Old<span style={{ color: '#F59E0B' }}>2</span><span style={{ color: G }}>New</span>
            </span>
          </button>

          {/* Desktop nav */}
          <div className="hp-desktop-nav" style={{ alignItems: 'center', gap: 4 }}>
            {/* Marketing routes (/recipes, /blog, /about) are web-only. In the
                native app they trigger a full WebView reload onto standalone
                public pages that show Sign In and no app chrome — which reads as
                a forced logout — so they are hidden in-app (isTWA). */}
            {!isTWA && (
              <>
                <a href="/recipes"
                  style={{ fontSize: 16, fontWeight: 500, color: TM, padding: '8px 16px', borderRadius: 5, fontFamily: SF, transition: 'color 0.15s', textDecoration: 'none' }}
                  onMouseEnter={e => e.currentTarget.style.color = T}
                  onMouseLeave={e => e.currentTarget.style.color = TM}
                >{t('landing.nav.recipes')}</a>
                <a href="/cookbooks"
                  style={{ fontSize: 16, fontWeight: 500, color: TM, padding: '8px 16px', borderRadius: 5, fontFamily: SF, transition: 'color 0.15s', textDecoration: 'none' }}
                  onMouseEnter={e => e.currentTarget.style.color = T}
                  onMouseLeave={e => e.currentTarget.style.color = TM}
                >{t('cookbooks.nav')}</a>
                <a href="/blog"
                  style={{ fontSize: 16, fontWeight: 500, color: TM, padding: '8px 16px', borderRadius: 5, fontFamily: SF, transition: 'color 0.15s', textDecoration: 'none' }}
                  onMouseEnter={e => e.currentTarget.style.color = T}
                  onMouseLeave={e => e.currentTarget.style.color = TM}
                >{t('landing.nav.blog')}</a>
                <a href="/about"
                  style={{ fontSize: 16, fontWeight: 500, color: TM, padding: '8px 16px', borderRadius: 5, fontFamily: SF, transition: 'color 0.15s', textDecoration: 'none' }}
                  onMouseEnter={e => e.currentTarget.style.color = T}
                  onMouseLeave={e => e.currentTarget.style.color = TM}
                >{t('landing.nav.about')}</a>
              </>
            )}
            {[
              { label: t('landing.nav.how'), action: () => scrollTo(howRef) },
              { label: t('landing.nav.faq'), action: () => scrollTo(faqRef) },
            ].map(({ label, action }) => (
              <button key={label} onClick={action}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, fontWeight: 500, color: TM, padding: '8px 16px', borderRadius: 5, fontFamily: SF, transition: 'color 0.15s' }}
                onMouseEnter={e => e.currentTarget.style.color = T}
                onMouseLeave={e => e.currentTarget.style.color = TM}
              >{label}</button>
            ))}
            <button onClick={onLogin}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, fontWeight: 500, color: TM, padding: '8px 16px', borderRadius: 5, fontFamily: SF, marginLeft: 4, transition: 'color 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.color = T}
              onMouseLeave={e => e.currentTarget.style.color = TM}
            >{t('landing.nav.signIn')}</button>
            <button onClick={onSignUp}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 4, padding: '10px 24px', fontSize: 16, fontWeight: 600, cursor: 'pointer', fontFamily: SF, marginLeft: 8, transition: 'background 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.background = GD}
              onMouseLeave={e => e.currentTarget.style.background = G}
            >{t('landing.nav.getStarted')}</button>
          </div>

          {/* Mobile controls: hamburger + CTA */}
          <div className="hp-mobile-cta" style={{ alignItems: 'center', gap: 10 }}>
            <button
              onClick={() => setMobileMenuOpen(o => !o)}
              aria-label={mobileMenuOpen ? t('landing.nav.closeMenu') : t('landing.nav.openMenu')}
              aria-expanded={mobileMenuOpen}
              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={T} strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {mobileMenuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
            <button onClick={onSignUp}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 4, padding: '9px 20px', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: SF }}
            >{t('landing.nav.getStarted')}</button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div className="hp-mobile-menu" style={{ borderTop: '1px solid #EDE8E1', background: 'white' }}>
            {/* Web-only marketing routes — hidden in the native app (see desktop nav note). */}
            {!isTWA && (
              <>
                <a href="/recipes"
                  style={{ display: 'block', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF, textDecoration: 'none', borderBottom: '1px solid #F3EFE9' }}
                >{t('landing.nav.recipes')}</a>
                <a href="/cookbooks"
                  style={{ display: 'block', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF, textDecoration: 'none', borderBottom: '1px solid #F3EFE9' }}
                >{t('cookbooks.nav')}</a>
                <a href="/blog"
                  style={{ display: 'block', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF, textDecoration: 'none', borderBottom: '1px solid #F3EFE9' }}
                >{t('landing.nav.blog')}</a>
                <a href="/about"
                  style={{ display: 'block', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF, textDecoration: 'none', borderBottom: '1px solid #F3EFE9' }}
                >{t('landing.nav.about')}</a>
              </>
            )}
            <button onClick={() => closeMenuAndScrollTo(howRef)}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF, borderBottom: '1px solid #F3EFE9' }}
            >{t('landing.nav.how')}</button>
            <button onClick={() => closeMenuAndScrollTo(faqRef)}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF, borderBottom: '1px solid #F3EFE9' }}
            >{t('landing.nav.faq')}</button>
            <button onClick={() => { setMobileMenuOpen(false); onLogin() }}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', cursor: 'pointer', fontSize: 17, fontWeight: 500, color: T, padding: '16px 24px', fontFamily: SF }}
            >{t('landing.nav.signIn')}</button>
          </div>
        )}
      </nav>

      {/* Language choice + Create Account / Sign In, directly under the logo bar */}
      <WelcomePanel onSignUp={onSignUp} onLogin={onLogin} />

      {/* ── HERO ────────────────────────────────────────────────────────── */}
      {/*
        hp-hero: 2-column on desktop (image left 58%, text right 42%)
                 stacked on mobile (image top, text below)
      */}
      {/*
        Background texture: bg-herbs.jpg — Freshness · herbs on marble · 8% opacity
      */}
      <section className="hp-hero">
        <div className="hp-hero-image">
          <img
            src="/images/hero-shrimp.jpg"
            alt={t('landing.hero.imgAlt')}
          />
        </div>

        <div className="hp-hero-text">
          <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: 2.5, color: '#7D8E7F', textTransform: 'uppercase', marginBottom: 28, fontFamily: SF }}>
            {t('landing.hero.eyebrow')}
          </p>
          <h1 style={{ fontFamily: SRF, fontSize: 'clamp(40px, 5vw, 68px)', fontWeight: 700, color: T, letterSpacing: -2, lineHeight: 1.02, marginBottom: 18 }}>
            {t('landing.hero.title')}
          </h1>
          <h2 style={{ fontFamily: SRF, fontSize: 'clamp(24px, 3vw, 42px)', fontWeight: 400, color: '#3D6B3F', letterSpacing: -0.5, lineHeight: 1.2, marginBottom: 48, fontStyle: 'italic' }}>
            {t('landing.hero.subtitle')}
          </h2>
          <div className="hp-hero-btns">
            <button onClick={onSignUp}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 4, padding: '15px 38px', fontSize: 17, fontWeight: 600, cursor: 'pointer', fontFamily: SF, transition: 'background 0.15s', whiteSpace: 'nowrap' }}
              onMouseEnter={e => e.currentTarget.style.background = GD}
              onMouseLeave={e => e.currentTarget.style.background = G}
            >{t('landing.hero.startFree')}</button>
            <button onClick={() => scrollTo(recipesRef)}
              style={{ background: 'transparent', color: T, border: '1.5px solid #C2BAB0', borderRadius: 4, padding: '14px 32px', fontSize: 17, fontWeight: 500, cursor: 'pointer', fontFamily: SF, transition: 'border-color 0.15s', whiteSpace: 'nowrap' }}
              onMouseEnter={e => e.currentTarget.style.borderColor = T}
              onMouseLeave={e => e.currentTarget.style.borderColor = '#C2BAB0'}
            >{t('landing.hero.browse')}</button>
          </div>
        </div>
      </section>

      {/* ── OLD2NEW CTA ─────────────────────────────────────────────────── */}
      {/* Hidden in TWA — no point advertising the Play listing inside the app itself */}
      {!isTWA && (
        <section style={{ padding: '72px 24px', background: '#F0FDF4' }}>
          <FadeIn style={{ maxWidth: 720, margin: '0 auto' }}>
            <Old2NewCTA />
          </FadeIn>
        </section>
      )}

      {/* ── RECIPE GALLERY ──────────────────────────────────────────────── */}
      <section ref={recipesRef} style={{ padding: '108px 40px', background: 'white', position: 'relative', overflow: 'hidden' }}>
        <BgTex file="bg-herbs-top.jpg" pos="center top" />
        <div style={{ maxWidth: 1240, margin: '0 auto', position: 'relative', zIndex: 2 }}>
          <FadeIn style={{ textAlign: 'center', marginBottom: 20 }}>
            <h2 style={{ fontFamily: SRF, fontSize: 'clamp(30px, 4vw, 52px)', fontWeight: 700, color: T, letterSpacing: -1.5, lineHeight: 1.05 }}>
              {t('landing.gallery.title')}
            </h2>
          </FadeIn>
          <FadeIn delay={0.05} style={{ textAlign: 'center', marginBottom: 72 }}>
            <p style={{ fontSize: 17, color: TM, lineHeight: 1.7, maxWidth: 560, margin: '0 auto', fontFamily: SF }}>
              {t('landing.gallery.subtitle')}
            </p>
          </FadeIn>
          <FadeIn delay={0.1}>
            <ul
              className="hp-recipes-grid"
              style={{ listStyle: 'none' }}
              onClick={e => {
                // Single delegated handler for the whole grid (rather than one
                // closure per card) — reads the slug straight off the DOM at
                // click-time, so it can't go stale per-item.
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                const link = e.target.closest('a[data-recipe-slug]')
                if (!link) return
                e.preventDefault()
                openQuickView(link.dataset.recipeSlug)
              }}
            >
              {PUBLIC_RECIPES.map(r => (
                <li key={r.slug} style={{ margin: 0 }}>
                  <a
                    href={`/recipes/${r.slug}`}
                    data-recipe-slug={r.slug}
                    style={{ display: 'block', textDecoration: 'none', color: 'inherit', borderRadius: 4, cursor: 'pointer' }}
                  >
                    <figure style={{ margin: 0 }}>
                      <img
                        src={r.heroImage}
                        alt={r.heroImageAlt}
                        style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 3, display: 'block' }}
                      />
                      <figcaption style={{
                        fontSize: 17, fontWeight: 600, color: T,
                        marginTop: 16, lineHeight: 1.4, fontFamily: SF,
                      }}>
                        {r.title}
                      </figcaption>
                    </figure>
                  </a>
                </li>
              ))}
            </ul>
          </FadeIn>
          {/* Web-only "see all" link to the public /recipes index — hidden in the
              native app, where the recipe cards above open an in-app quick-view. */}
          {!isTWA && (
            <FadeIn delay={0.15} style={{ textAlign: 'center', marginTop: 56 }}>
              <a href="/recipes"
                style={{
                  display: 'inline-block', background: 'transparent', color: T,
                  border: '1.5px solid #C2BAB0', borderRadius: 4, padding: '14px 32px',
                  fontSize: 17, fontWeight: 500, fontFamily: SF, textDecoration: 'none',
                  transition: 'border-color 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.borderColor = T}
                onMouseLeave={e => e.currentTarget.style.borderColor = '#C2BAB0'}
              >
                {t('landing.gallery.exploreAll')}
              </a>
            </FadeIn>
          )}
        </div>
      </section>

      {/* ── HOW IT WORKS ────────────────────────────────────────────────── */}
      <section id="how-it-works" ref={howRef} style={{ padding: '100px 32px 110px', background: CRM, position: 'relative', overflow: 'hidden', marginTop: -10 }}>
        <BgTex file="bg-cuttingboard.jpg" pos="center" />
        <FadeIn style={{ maxWidth: 1175, margin: '0 auto', position: 'relative', zIndex: 2 }}>
          <img
            src="/images/4-easy-steps.png"
            alt={t('landing.how.imgAlt')}
            style={{
              width: '100%',
              maxWidth: 1175,
              height: 'auto',
              display: 'block',
              margin: '0 auto',
              borderRadius: 20,
              boxShadow: '0 8px 40px rgba(0,0,0,0.12)',
            }}
          />
        </FadeIn>
      </section>

      {/* ── EDITORIAL SPLIT ─────────────────────────────────────────────── */}
      {/*
        hp-editorial: image left 56%, text right 44% on desktop
                      stacked on mobile
      */}
      {/*
        Background texture: bg-harvest.jpg — Seasonal · garden harvest at edges · 15% opacity
      */}
      <section className="hp-editorial" style={{ background: 'white', position: 'relative', overflow: 'hidden', marginTop: -10 }}>
        <BgTex file="bg-harvest.jpg" />

        {/*
          Replace <ImgPh> with:
          <img
            src="/images/story-kitchen.jpg"
            alt={t('landing.kitchenAlt')}
            className="hp-editorial-img"
            style={{ objectFit: 'cover', width: '100%', height: '100%', display: 'block' }}
          />
          Recommended: 1400×900px · warm kitchen/cooking scene · natural light
        */}
        <div className="hp-editorial-img" style={{ position: 'relative', zIndex: 2 }}>
          <img
            src="/images/story-kitchen.jpg"
            alt={t('landing.story.imgAlt')}
          />
        </div>

        <FadeIn className="hp-editorial-text" style={{ position: 'relative', zIndex: 2, background: 'rgba(255,252,246,0.96)' }}>
          <div>
            <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: 2.5, color: '#7D8E7F', textTransform: 'uppercase', marginBottom: 24, fontFamily: SF }}>
              {t('landing.story.eyebrow')}
            </p>
            <h2 style={{ fontFamily: SRF, fontSize: 'clamp(26px, 3.5vw, 44px)', fontWeight: 700, color: T, letterSpacing: -1.2, lineHeight: 1.15, marginBottom: 24 }}>
              {t('landing.story.title')}
            </h2>
            <p style={{ fontSize: 16, color: TM, lineHeight: 1.85, marginBottom: 40, fontFamily: SF }}>
              {t('landing.story.body')}
            </p>
            <button onClick={onSignUp}
              style={{
                background: 'transparent', color: GD,
                border: '1.5px solid #22C55E', borderRadius: 4,
                padding: '13px 30px', fontSize: 17, fontWeight: 600,
                cursor: 'pointer', fontFamily: SF, transition: 'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = G; e.currentTarget.style.color = 'white'; e.currentTarget.style.borderColor = G }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = GD; e.currentTarget.style.borderColor = '#22C55E' }}
            >{t('landing.story.cta')}</button>
          </div>
        </FadeIn>
      </section>

      {/* ── WHY PEOPLE LOVE OLD2NEW ──────────────────────────────────── */}
      <section style={{ padding: '112px 40px', background: 'white', position: 'relative', overflow: 'hidden', marginTop: -10 }}>
        <BgTex file="bg-kitchen.jpg" pos="center" />
        <div style={{ maxWidth: 1100, margin: '0 auto', position: 'relative', zIndex: 2 }}>
          <FadeIn style={{ textAlign: 'center', marginBottom: 80 }}>
            <h2 style={{ fontFamily: SRF, fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 700, color: T, letterSpacing: -1.2 }}>
              {t('landing.why.title')}
            </h2>
          </FadeIn>
          <FadeIn delay={0.1}>
            <div className="hp-trust">
              {TRUST.map((item, i) => (
                <div key={i} style={{ background: 'rgba(255,252,246,0.94)', borderRadius: 16, padding: '40px 36px', boxShadow: '0 8px 32px rgba(0,0,0,0.07)', border: '1px solid rgba(80,60,40,0.07)' }}>
                  <div style={{ width: 28, height: 2, background: G, marginBottom: 32 }} />
                  <h3 style={{ fontFamily: SRF, fontSize: 22, fontWeight: 700, color: T, marginBottom: 22, lineHeight: 1.25, letterSpacing: -0.5 }}>
                    {t(item.title)}
                  </h3>
                  {item.paragraphs.map((p, j) => (
                    <p key={j} style={{
                      fontSize: 17, color: TM, lineHeight: 1.95, fontFamily: SF,
                      whiteSpace: 'pre-line',
                      marginBottom: j < item.paragraphs.length - 1 ? 18 : 0,
                    }}>
                      {t(p)}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ── FOOD SHOWCASE ───────────────────────────────────────────── */}
      <section style={{ padding: '112px 40px', background: CRM, marginTop: -10 }}>
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
          <FadeIn style={{ textAlign: 'center', marginBottom: 56 }}>
            <h2 style={{ fontFamily: SRF, fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 700, color: T, letterSpacing: -1.2, marginBottom: 18 }}>
              {t('landing.showcase.title')}
            </h2>
            <p style={{ fontSize: 16, color: TM, lineHeight: 1.75, maxWidth: 500, margin: '0 auto', fontFamily: SF }}>
              {t('landing.showcase.subtitle')}
            </p>
          </FadeIn>
          <FadeIn delay={0.1}>
            <div className="hp-recipes-grid-3">
              {FOOD_SHOWCASE.map(img => (
                <img
                  key={img.src}
                  src={img.src}
                  alt={t(img.altKey)}
                  style={{ width: '100%', aspectRatio: '1 / 1', objectFit: 'cover', borderRadius: 12, display: 'block' }}
                />
              ))}
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ── FAQ ─────────────────────────────────────────────────────────── */}
      <section id="faq" ref={faqRef} style={{ padding: '88px 40px', background: 'white', position: 'relative', overflow: 'hidden', marginTop: -10 }}>
        <BgTex file="bg-kitchen.jpg" pos="center" />
        <FadeIn style={{ maxWidth: 1100, margin: '0 auto', position: 'relative', zIndex: 2 }}>
          <div className="hp-faq" style={{ background: 'rgba(255,252,246,0.93)', borderRadius: 18, padding: 'clamp(40px, 5vw, 72px)', boxShadow: '0 16px 45px rgba(0,0,0,0.08)', border: '1px solid rgba(80,60,40,0.08)' }}>

            {/* Left: editorial intro */}
            <div className="hp-faq-intro">
              <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: 2.5, color: '#7D8E7F', textTransform: 'uppercase', marginBottom: 20, fontFamily: SF }}>
                {t('landing.faq.eyebrow')}
              </p>
              <h2 style={{ fontFamily: SRF, fontSize: 'clamp(24px, 3vw, 36px)', fontWeight: 700, color: T, letterSpacing: -1, lineHeight: 1.2, marginBottom: 20 }}>
                {t('landing.faq.title')}
              </h2>
              <p style={{ fontSize: 17, color: TM, lineHeight: 1.85, fontFamily: SF, marginBottom: 16 }}>
                {t('landing.faq.intro1')}
              </p>
              <p style={{ fontSize: 17, color: TM, lineHeight: 1.85, fontFamily: SF }}>
                {t('landing.faq.intro2')}
              </p>
            </div>

            {/* Right: accordion */}
            <div style={{ flex: 1 }}>
              {FAQ.map(item => {
                const a = (isTWA && item.aApp) ? item.aApp : item.a
                return <FaqItem key={item.id} q={t(item.q)} a={t(a)} />
              })}
            </div>

          </div>
        </FadeIn>
      </section>

      {/* ── FINAL CTA ────────────────────────────────────────────────── */}
      <section style={{
        position: 'relative',
        overflow: 'hidden',
        minHeight: 580,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: 'url(/images/bg-cta.jpg)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        marginTop: -10,
      }}>
        {/* Dark warm overlay for text readability over the lifestyle photo */}
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(16,10,4,0.58)', zIndex: 1, pointerEvents: 'none' }} />

        <FadeIn style={{ position: 'relative', zIndex: 2, textAlign: 'center', padding: '116px 40px', maxWidth: 560, width: '100%' }}>
          <h2 style={{
            fontFamily: SRF, fontSize: 'clamp(30px, 4vw, 52px)', fontWeight: 700,
            color: 'white', letterSpacing: -1.5, lineHeight: 1.07, marginBottom: 20,
          }}>
            {t('landing.cta.title')}
          </h2>
          <p style={{ fontSize: 17, color: 'rgba(255,255,255,0.72)', lineHeight: 1.7, marginBottom: 48, fontFamily: SF }}>
            {t('landing.cta.sub')}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 300, margin: '0 auto' }}>
            <button onClick={onSignUp}
              style={{ background: G, color: 'white', border: 'none', borderRadius: 4, padding: '17px 36px', fontSize: 17, fontWeight: 600, cursor: 'pointer', fontFamily: SF, transition: 'background 0.15s' }}
              onMouseEnter={e => e.currentTarget.style.background = GD}
              onMouseLeave={e => e.currentTarget.style.background = G}
            >{t('landing.cta.startFree')}</button>
            <button onClick={onLogin}
              style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.6)', fontSize: 16, cursor: 'pointer', fontFamily: SF, padding: '6px 0' }}
            >
              {t('landing.cta.haveAccount')}{' '}
              <span style={{ color: 'white', fontWeight: 600 }}>{t('landing.cta.signIn')}</span>
            </button>
          </div>
        </FadeIn>
      </section>

      {/* ── FOOTER ──────────────────────────────────────────────────────── */}
      <footer style={{ background: '#F2EDE5', position: 'relative', overflow: 'hidden', marginTop: -10 }}>
        <BgTex file="bg-footer.jpg" pos="center top" />
        <div style={{ maxWidth: 1320, margin: '0 auto', padding: '56px 40px 44px', position: 'relative', zIndex: 2 }}>

          {/* Top row: Logo + tagline | Social icons */}
          <div className="hp-footer-top" style={{ marginBottom: 40 }}>
            <div>
              <button
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                aria-label={t('landing.footer.backToTop')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}
              >
                <div style={{ width: 44, height: 44, borderRadius: 10, background: G, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 23 }}>🌿</div>
                <span style={{ fontSize: 25, fontWeight: 700, color: T, letterSpacing: -0.5, fontFamily: SF }}>
                  Old<span style={{ color: '#F59E0B' }}>2</span><span style={{ color: G }}>New</span>
                </span>
              </button>
              <p style={{ fontSize: 17, color: '#5A5A5A', fontFamily: SF, paddingLeft: 54 }}>
                {t('landing.footer.tagline')}
              </p>
            </div>
            {SOCIALS_LIVE && (
              <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
                {SOCIALS.map(({ label, href, icon }) => (
                  // target="_blank" opens a new tab correctly on the regular website, but
                  // inside the Android TWA (no tab UI) it can bounce back into the app instead
                  // of handing off to a browser/native app — so skip it there.
                  <a key={label} href={href} aria-label={label} {...(!isTWA && { target: '_blank', rel: 'noopener noreferrer' })}
                    style={{ color: '#2B2B2B', display: 'flex', transition: 'color 0.18s' }}
                    onMouseEnter={e => e.currentTarget.style.color = G}
                    onMouseLeave={e => e.currentTarget.style.color = '#2B2B2B'}
                  >{icon}</a>
                ))}
              </div>
            )}
          </div>

          {/* Divider */}
          <div style={{ borderTop: '1px solid rgba(80,60,40,0.12)', marginBottom: 28 }} />

          {/* Links row: all centered */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 4, marginBottom: 32 }}>
            {/* Web-only marketing routes — hidden in the native app (see desktop nav note). */}
            {!isTWA && (
              <>
                <a href="/recipes"
                  style={{ fontSize: 15, color: '#2B2B2B', fontFamily: SF, padding: '4px 10px', borderRadius: 4, textDecoration: 'none' }}
                  onMouseEnter={e => e.target.style.color = G}
                  onMouseLeave={e => e.target.style.color = '#2B2B2B'}
                >{t('landing.nav.recipes')}</a>
                <a href="/cookbooks"
                  style={{ fontSize: 15, color: '#2B2B2B', fontFamily: SF, padding: '4px 10px', borderRadius: 4, textDecoration: 'none' }}
                  onMouseEnter={e => e.target.style.color = G}
                  onMouseLeave={e => e.target.style.color = '#2B2B2B'}
                >{t('cookbooks.nav')}</a>
                <a href="/blog"
                  style={{ fontSize: 15, color: '#2B2B2B', fontFamily: SF, padding: '4px 10px', borderRadius: 4, textDecoration: 'none' }}
                  onMouseEnter={e => e.target.style.color = G}
                  onMouseLeave={e => e.target.style.color = '#2B2B2B'}
                >{t('landing.nav.blog')}</a>
                <a href="/about"
                  style={{ fontSize: 15, color: '#2B2B2B', fontFamily: SF, padding: '4px 10px', borderRadius: 4, textDecoration: 'none' }}
                  onMouseEnter={e => e.target.style.color = G}
                  onMouseLeave={e => e.target.style.color = '#2B2B2B'}
                >{t('landing.nav.about')}</a>
              </>
            )}
            {[
              { label: t('landing.nav.how'), action: () => scrollTo(howRef) },
              { label: t('landing.nav.faq'), action: () => scrollTo(faqRef) },
            ].map(({ label, action }) => (
              <button key={label} onClick={action}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 15, color: '#2B2B2B', fontFamily: SF, padding: '4px 10px', borderRadius: 4 }}
                onMouseEnter={e => e.currentTarget.style.color = G}
                onMouseLeave={e => e.currentTarget.style.color = '#2B2B2B'}
              >{label}</button>
            ))}
            <span style={{ color: '#D1C9BE', fontSize: 15, padding: '0 2px' }}>·</span>
            <a href="/privacy.html" style={{ fontSize: 15, color: '#2B2B2B', textDecoration: 'none', padding: '4px 10px' }} onMouseEnter={e => e.target.style.color = G} onMouseLeave={e => e.target.style.color = '#2B2B2B'}>{t('landing.footer.privacy')}</a>
            <a href="/terms.html"   style={{ fontSize: 15, color: '#2B2B2B', textDecoration: 'none', padding: '4px 10px' }} onMouseEnter={e => e.target.style.color = G} onMouseLeave={e => e.target.style.color = '#2B2B2B'}>{t('landing.footer.terms')}</a>
            {/* /contact is a web-only public page (full reload, no app chrome) — hidden in-app. */}
            {!isTWA && <a href="/contact" style={{ fontSize: 15, color: '#2B2B2B', textDecoration: 'none', padding: '4px 10px' }} onMouseEnter={e => e.target.style.color = G} onMouseLeave={e => e.target.style.color = '#2B2B2B'}>{t('landing.footer.contact')}</a>}
          </div>

          {/* Legal */}
          <p style={{ fontSize: 13, color: '#666666', textAlign: 'center', lineHeight: 1.8, fontFamily: SF }}>
            {t('landing.footer.legal')}
          </p>

        </div>
      </footer>

      {quickViewRecipe && (
        <RecipeQuickViewModal
          recipe={quickViewRecipe}
          onClose={closeQuickView}
          // Leave the quick view properly before opening Create Account, so the
          // URL goes back from /recipes/:slug to / (a public URL left behind
          // here is what stranded App Review on the Sign In screen).
          onSignUp={() => { closeQuickView(); onSignUp() }}
        />
      )}
    </div>
  )
}
