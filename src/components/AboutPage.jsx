import useDocumentHead from '../seo/useDocumentHead.js'
import { ABOUT_META, aboutPageJsonLd } from '../seo/seoHelpers.js'
import { PublicHeader, PublicFooter } from './shared/PublicPageChrome.jsx'
import Old2NewCTA from './Old2NewCTA.jsx'
import { useI18n } from '../i18n/index.jsx'

const T   = '#111827'
const TM  = '#6B7280'
const SF  = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
const SRF = 'Georgia, "Times New Roman", serif'

const ABOUT_BODY = [
  ['h2', 'publicpages.about.b01'],
  ['p', 'publicpages.about.b02'],
  ['p', 'publicpages.about.b03'],
  ['p', 'publicpages.about.b04'],
  ['p', 'publicpages.about.b05'],
  ['p', 'publicpages.about.b06'],
  ['p', 'publicpages.about.b07'],
  ['h2', 'publicpages.about.b08'],
  ['p', 'publicpages.about.b09'],
  ['p', 'publicpages.about.b10'],
  ['q', 'publicpages.about.b11'],
  ['p', 'publicpages.about.b12'],
  ['h2', 'publicpages.about.b13'],
  ['p', 'publicpages.about.b14'],
  ['p', 'publicpages.about.b15'],
  ['p', 'publicpages.about.b16'],
  ['p', 'publicpages.about.b17'],
  ['h2', 'publicpages.about.b18'],
  ['p', 'publicpages.about.b19'],
  ['p', 'publicpages.about.b20'],
  ['p', 'publicpages.about.b21'],
  ['p', 'publicpages.about.b22'],
  ['h2', 'publicpages.about.b23'],
  ['p', 'publicpages.about.b24'],
  ['p', 'publicpages.about.b25'],
  ['p', 'publicpages.about.b26'],
  ['p', 'publicpages.about.b27'],
  ['h2', 'publicpages.about.b28'],
  ['p', 'publicpages.about.b29'],
  ['p', 'publicpages.about.b30'],
  ['p', 'publicpages.about.b31'],
  ['p', 'publicpages.about.b32'],
  ['em', 'publicpages.about.b33'],
]

const CONTINUE_LINKS = [
  { href: '/blog', key: 'publicpages.about.link1' },
  { href: '/blog/what-is-recipe-transformation', key: 'publicpages.about.link2' },
  { href: '/blog/what-can-i-make-with-chicken', key: 'publicpages.about.link3' },
  { href: '/blog/healthy-ingredient-swaps', key: 'publicpages.about.link4' },
  { href: '/blog/how-to-make-comfort-food-healthier', key: 'publicpages.about.link5' },
]

// Static public page — no slug, no not-found branch, this route always
// resolves. Structurally the same as BlogPostPage.jsx (hero, narrative body
// via .blog-content, internal links, shared Old2NewCTA) but hand-authored
// JSX instead of markdown since this isn't part of the blog library.
export default function AboutPage({ onSignUp, onLogin }) {
  const { t } = useI18n()
  useDocumentHead({
    title: ABOUT_META.title,
    description: ABOUT_META.description,
    canonical: ABOUT_META.canonical,
    image: ABOUT_META.image,
    jsonLd: [aboutPageJsonLd()],
  })

  return (
    <div style={{ background: 'white', minHeight: '100vh', fontFamily: SF, overflowX: 'hidden' }}>
      <PublicHeader onSignUp={onSignUp} onLogin={onLogin} />

      <main style={{ maxWidth: 720, margin: '0 auto', padding: '0 0 40px' }}>
        {/* Breadcrumb */}
        <nav aria-label={t('publicpages.breadcrumb.label')} style={{ padding: '20px 20px 0' }}>
          <ol style={{ display: 'flex', flexWrap: 'wrap', gap: 6, listStyle: 'none', fontSize: 13, color: TM, fontFamily: SF }}>
            <li><a href="/" style={{ color: TM, textDecoration: 'none' }}>{t('publicpages.breadcrumb.home')}</a></li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" style={{ color: T, fontWeight: 600 }}>{t('publicpages.about.crumb')}</li>
          </ol>
        </nav>

        {/* Hero */}
        <header style={{ padding: '20px 20px 0' }}>
          <h1 style={{
            fontFamily: SRF, fontSize: 'clamp(28px, 4vw, 44px)', fontWeight: 700,
            color: T, letterSpacing: -1, lineHeight: 1.1, marginBottom: 12,
          }}>
            {t('publicpages.about.title')}
          </h1>
          <p style={{ fontSize: 18, color: TM, lineHeight: 1.5, fontFamily: SF, marginBottom: 4 }}>
            {t('publicpages.about.lead')}
          </p>
        </header>

        {/* Body */}
        <div className="blog-content" style={{ padding: '8px 20px 0' }}>
          {ABOUT_BODY.map(([tag, key]) => {
            const text = t(key)
            if (tag === 'h2') return <h2 key={key}>{text}</h2>
            if (tag === 'q') return <blockquote key={key}><p>{text}</p></blockquote>
            if (tag === 'em') return <p key={key}><em>{text}</em></p>
            return <p key={key}>{text}</p>
          })}
        </div>

        {/* Continue Exploring */}
        <div style={{ padding: '8px 20px 0' }}>
          <h2 style={{ fontFamily: SRF, fontSize: 22, fontWeight: 700, color: T, margin: '20px 0 14px', letterSpacing: -0.3 }}>
            {t('publicpages.about.continue')}
          </h2>
          <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {CONTINUE_LINKS.map(({ href, key }) => (
              <li key={href}>
                <a href={href} style={{ color: 'var(--green-dark, #16A34A)', fontWeight: 600, fontSize: 15.5, textDecoration: 'underline', fontFamily: SF }}>
                  {t(key)}
                </a>
              </li>
            ))}
          </ul>
        </div>

        {/* CTA — one shared component, not duplicated. */}
        <div style={{ padding: '8px 20px 0' }}>
          <Old2NewCTA />
        </div>
      </main>

      <PublicFooter />
    </div>
  )
}
