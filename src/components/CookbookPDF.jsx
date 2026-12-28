import { Document, Page, Text, View, Image, StyleSheet, Link, Svg, Path, Rect, Line, Circle, Font } from '@react-pdf/renderer'
import { HEALTH_SOURCES } from '../data/healthSources.js'
import { HEALTH_GOALS } from '../data/healthGoals.js'
import { translate } from '../i18n/index.jsx'
import { recipeKey } from '../cookbook/cookbookImages.js'

// Personal cookbook (members). A printable keepsake: one of three cover
// designs, the customer's title, author and optional dedication and photo, a
// table of contents with page numbers, one consistent layout per recipe with
// its food photo and estimated nutrition, and the sources/disclaimer page
// (App Store 1.4.1). Cover artwork is drawn from vector shapes, so a cookbook
// never costs an image generation. Built-in PDF fonts only (no downloads).
//
// The table of contents needs each recipe's first page, which is only known
// after layout, so the PDF is laid out twice: first with `onRecipePage`
// recording page numbers, then with `tocPages` filled in. Both passes have
// identical structure, so pagination does not change between them.

export const TEMPLATES = {
  heirloom: {
    id: 'heirloom',
    paper: '#FBF6EC', ink: '#3B2A20', accent: '#7A3E2B', soft: '#EFE3CF', muted: '#6B5A4C',
    titleFont: 'Times-Bold', bodyFont: 'Times-Roman', italicFont: 'Times-Italic', boldFont: 'Times-Bold',
  },
  fresh: {
    id: 'fresh',
    paper: '#FFFFFF', ink: '#14281A', accent: '#15803D', soft: '#E8F5EC', muted: '#4F6B51',
    titleFont: 'Helvetica-Bold', bodyFont: 'Helvetica', italicFont: 'Helvetica-Oblique', boldFont: 'Helvetica-Bold',
  },
  country: {
    id: 'country',
    paper: '#FFF9EC', ink: '#3A2418', accent: '#A63A2E', soft: '#F6E7C8', muted: '#6E5444',
    titleFont: 'Times-Bold', bodyFont: 'Helvetica', italicFont: 'Times-Italic', boldFont: 'Helvetica-Bold',
  },
}
export const TEMPLATE_IDS = Object.keys(TEMPLATES)

const PAGE_SIZE = 'LETTER' // US printing (8.5 × 11 in)
const PAGE_W = 612
const PAGE_H = 792
// Keeps the cover's bottom line clear of each design's artwork.
const COVER_FOOT_BOTTOM = { heirloom: 62, fresh: 28, country: 40 }
const TWO_COLUMN_INGREDIENTS_FROM = 7

// Whole words only: no "esti-mated" breaks in titles and steps.
Font.registerHyphenationCallback(word => [word])

function makeStyles(th) {
  return StyleSheet.create({
    page: { fontFamily: th.bodyFont, fontSize: 11.5, color: th.ink, backgroundColor: th.paper, paddingTop: 54, paddingBottom: 64, paddingHorizontal: 58 },
    cover: { backgroundColor: th.paper, fontFamily: th.bodyFont, color: th.ink, padding: 0 },
    coverInner: { position: 'absolute', top: 72, left: 72, right: 72, bottom: 72, alignItems: 'center', justifyContent: 'center' },
    coverKicker: { fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: th.accent, marginBottom: 14, fontFamily: th.boldFont },
    coverTitle: { fontSize: 38, fontFamily: th.titleFont, color: th.ink, textAlign: 'center', lineHeight: 1.15 },
    coverAuthor: { fontSize: 16, fontFamily: th.italicFont, color: th.muted, textAlign: 'center', marginTop: 16 },
    coverPhoto: { width: 300, height: 300, objectFit: 'cover', marginBottom: 26, borderWidth: 6, borderColor: '#FFFFFF' },
    coverFoot: { position: 'absolute', bottom: 40, left: 72, right: 72, textAlign: 'center', fontSize: 9.5, color: th.muted },

    centerPage: { fontFamily: th.bodyFont, color: th.ink, backgroundColor: th.paper, padding: 90, justifyContent: 'center', alignItems: 'center' },
    dedication: { fontSize: 18, fontFamily: th.italicFont, color: th.ink, textAlign: 'center', lineHeight: 1.6 },

    h1: { fontSize: 26, fontFamily: th.titleFont, color: th.ink, marginBottom: 6 },
    rule: { height: 2, width: 64, backgroundColor: th.accent, marginBottom: 18 },
    tocRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 9 },
    tocNum: { width: 28, fontSize: 12, color: th.accent, fontFamily: th.boldFont },
    tocName: { fontSize: 12.5, color: th.ink, maxWidth: 380 },
    tocDots: { flex: 1, borderBottomWidth: 1, borderBottomColor: th.soft, borderStyle: 'dotted', marginHorizontal: 6, marginBottom: 3 },
    tocPage: { fontSize: 12, color: th.muted, width: 28, textAlign: 'right' },

    recipeName: { fontSize: 24, fontFamily: th.titleFont, color: th.ink, lineHeight: 1.2, marginBottom: 6 },
    meta: { fontSize: 11, color: th.muted, marginBottom: 12 },
    badges: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
    badge: { fontSize: 9.5, color: th.accent, backgroundColor: th.soft, borderRadius: 9, paddingVertical: 2, paddingHorizontal: 8, marginRight: 5, marginBottom: 4, fontFamily: th.boldFont },
    photo: { width: '100%', height: 185, objectFit: 'cover', borderRadius: 6, marginBottom: 12 },
    section: { fontSize: 10, letterSpacing: 1.2, textTransform: 'uppercase', color: th.accent, fontFamily: th.boldFont, marginBottom: 8, marginTop: 4 },
    ingRow: { flexDirection: 'row', marginBottom: 5 },
    ingGrid: { flexDirection: 'row', flexWrap: 'wrap' },
    ingCol: { width: '50%', paddingRight: 10 },
    ingDot: { width: 12, color: th.accent, fontSize: 11.5 },
    ingText: { flex: 1, fontSize: 11.5, lineHeight: 1.45 },
    ingNote: { fontSize: 10, color: th.muted, fontFamily: th.italicFont },
    stepRow: { flexDirection: 'row', marginBottom: 7 },
    stepNum: { width: 20, fontSize: 11.5, color: th.accent, fontFamily: th.boldFont },
    stepText: { flex: 1, fontSize: 11.5, lineHeight: 1.5 },
    nutrition: { marginBottom: 14, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: th.soft, borderRadius: 6 },
    nutritionTitle: { fontSize: 9.5, color: th.muted, marginBottom: 6 },
    nutritionRow: { flexDirection: 'row', flexWrap: 'wrap' },
    nItem: { width: 82, alignItems: 'center' },
    nValue: { fontSize: 14, fontFamily: th.boldFont, color: th.ink },
    nLabel: { fontSize: 8.5, color: th.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 1 },

    footer: { position: 'absolute', bottom: 28, left: 58, right: 58, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    footerText: { fontSize: 8.5, color: th.muted, maxWidth: 420 },
    footerPage: { fontSize: 10, color: th.ink, fontFamily: th.boldFont },
    refText: { fontSize: 9, color: th.ink, lineHeight: 1.45, marginBottom: 3 },
    refTitle: { fontSize: 9, fontFamily: th.boldFont, color: th.ink },
    refLink: { fontSize: 8, color: th.accent, marginBottom: 2 },
  })
}

// ── Vector cover artwork (reusable, no generation cost) ─────────────────────
function CoverArt({ th }) {
  if (th.id === 'heirloom') {
    // Double-ruled frame with corner diamonds.
    const corners = [[54, 54], [PAGE_W - 54, 54], [54, PAGE_H - 54], [PAGE_W - 54, PAGE_H - 54]]
    return (
      <Svg width={PAGE_W} height={PAGE_H} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Rect x={36} y={36} width={PAGE_W - 72} height={PAGE_H - 72} stroke={th.accent} strokeWidth={2} fill="none" />
        <Rect x={46} y={46} width={PAGE_W - 92} height={PAGE_H - 92} stroke={th.accent} strokeWidth={0.75} fill="none" />
        {corners.map(([x, y], i) => (
          <Path key={i} d={`M ${x} ${y - 8} L ${x + 8} ${y} L ${x} ${y + 8} L ${x - 8} ${y} Z`} fill={th.accent} />
        ))}
        <Line x1={PAGE_W / 2 - 60} y1={PAGE_H - 150} x2={PAGE_W / 2 + 60} y2={PAGE_H - 150} stroke={th.accent} strokeWidth={1} />
        <Circle cx={PAGE_W / 2} cy={PAGE_H - 150} r={3} fill={th.accent} />
      </Svg>
    )
  }
  if (th.id === 'fresh') {
    // Green band and a simple leaf.
    const cx = PAGE_W / 2
    return (
      <Svg width={PAGE_W} height={PAGE_H} style={{ position: 'absolute', top: 0, left: 0 }}>
        <Rect x={0} y={0} width={PAGE_W} height={18} fill={th.accent} />
        <Rect x={0} y={PAGE_H - 120} width={PAGE_W} height={120} fill={th.soft} />
        <Path d={`M ${cx} ${PAGE_H - 104} C ${cx + 30} ${PAGE_H - 104}, ${cx + 30} ${PAGE_H - 62}, ${cx} ${PAGE_H - 58} C ${cx - 30} ${PAGE_H - 62}, ${cx - 30} ${PAGE_H - 104}, ${cx} ${PAGE_H - 104} Z`} fill={th.accent} />
        <Line x1={cx} y1={PAGE_H - 100} x2={cx} y2={PAGE_H - 56} stroke="#FFFFFF" strokeWidth={1.5} />
      </Svg>
    )
  }
  // country: gingham border
  const sq = 12
  const cells = []
  for (let x = 0; x < PAGE_W; x += sq) {
    for (const y of [0, sq, PAGE_H - 2 * sq, PAGE_H - sq]) {
      if (((x / sq) + Math.round(y / sq)) % 2 === 0) cells.push([x, y])
    }
  }
  for (let y = 2 * sq; y < PAGE_H - 2 * sq; y += sq) {
    for (const x of [0, sq, PAGE_W - 2 * sq, PAGE_W - sq]) {
      if ((Math.round(x / sq) + (y / sq)) % 2 === 0) cells.push([x, y])
    }
  }
  return (
    <Svg width={PAGE_W} height={PAGE_H} style={{ position: 'absolute', top: 0, left: 0 }}>
      <Rect x={0} y={0} width={PAGE_W} height={2 * sq} fill={th.soft} />
      <Rect x={0} y={PAGE_H - 2 * sq} width={PAGE_W} height={2 * sq} fill={th.soft} />
      <Rect x={0} y={0} width={2 * sq} height={PAGE_H} fill={th.soft} />
      <Rect x={PAGE_W - 2 * sq} y={0} width={2 * sq} height={PAGE_H} fill={th.soft} />
      {cells.map(([x, y], i) => <Rect key={i} x={x} y={y} width={sq} height={sq} fill={th.accent} opacity={0.55} />)}
    </Svg>
  )
}

function Footer({ s, label }) {
  return (
    <View style={s.footer} fixed>
      <Text style={s.footerText}>{label}</Text>
      <Text style={s.footerPage} render={({ pageNumber }) => `${pageNumber}`} />
    </View>
  )
}

function RecipePage({ s, recipe, index, image, lang, footer, onRecipePage }) {
  const t = (key, vars) => translate(lang, key, vars)
  const r = recipe.transformedRecipe || {}
  const m = recipe.macros?.after || {}
  const cal = recipe.caloriesAfter
  const key = recipeKey(recipe, index)
  const metaParts = [
    r.servings ? t(r.servings === 1 ? 'saved.pdf.servingOne' : 'saved.pdf.servingOther', { count: r.servings }) : null,
    r.prepTime ? t('saved.pdf.prep', { time: r.prepTime }) : null,
    r.cookTime ? t('saved.pdf.cook', { time: r.cookTime }) : null,
  ].filter(Boolean).join('  ·  ')
  const nut = [
    cal ? [cal, t('saved.pdf.calories')] : null,
    m.protein ? [`${m.protein}g`, t('saved.pdf.protein')] : null,
    m.carbs ? [`${m.carbs}g`, t('saved.pdf.carbs')] : null,
    m.fat ? [`${m.fat}g`, t('saved.pdf.fat')] : null,
    m.fiber ? [`${m.fiber}g`, t('saved.pdf.fiber')] : null,
  ].filter(Boolean)

  return (
    <Page size={PAGE_SIZE} style={s.page} wrap>
      {/* Records the page this recipe starts on (first layout pass). */}
      <Text render={({ pageNumber }) => { onRecipePage?.(key, pageNumber); return '' }} />
      <Text style={s.recipeName}>{r.name || recipe.originalName || t('saved.pdf.recipeFallback')}</Text>
      {metaParts ? <Text style={s.meta}>{metaParts}</Text> : null}
      {recipe.diets?.length > 0 && (
        <View style={s.badges}>
          {recipe.diets.map((d, i) => <Text key={i} style={s.badge}>{d}</Text>)}
        </View>
      )}
      {image ? <Image src={image} style={s.photo} /> : null}

      {/* Nutrition sits with the recipe header so it never ends up alone on a page. */}
      {nut.length > 0 && (
        <View style={s.nutrition} wrap={false}>
          <Text style={s.nutritionTitle}>{t('keepsake.pdf.nutritionTitle')}</Text>
          <View style={s.nutritionRow}>
            {nut.map(([v, l]) => (
              <View key={l} style={s.nItem}><Text style={s.nValue}>{v}</Text><Text style={s.nLabel}>{l}</Text></View>
            ))}
          </View>
        </View>
      )}

      {r.ingredients?.length > 0 && (
        <View>
          <Text style={s.section}>{t('saved.pdf.ingredients')}</Text>
          <View style={r.ingredients.length >= TWO_COLUMN_INGREDIENTS_FROM ? s.ingGrid : null}>
          {r.ingredients.map((ing, i) => (
            <View key={i} style={[s.ingRow, r.ingredients.length >= TWO_COLUMN_INGREDIENTS_FROM ? s.ingCol : null]} wrap={false}>
              <Text style={s.ingDot}>•</Text>
              <Text style={s.ingText}>
                {[ing.amount, ing.item].filter(Boolean).join(' ')}
                {ing.note ? <Text style={s.ingNote}> ({ing.note})</Text> : null}
              </Text>
            </View>
          ))}
          </View>
        </View>
      )}

      {r.instructions?.length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Text style={s.section}>{t('saved.pdf.instructions')}</Text>
          {r.instructions.map((step, i) => (
            <View key={i} style={s.stepRow} wrap={false}>
              <Text style={s.stepNum}>{i + 1}.</Text>
              <Text style={s.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      )}

      <Footer s={s} label={footer} />
    </Page>
  )
}

// options:  { template, title, author, dedication, photo (data URL or null) }
// images:   { [recipeKey]: data URL }
// tocPages: { [recipeKey]: page number } (second layout pass)
export default function CookbookPDF({ recipes, generatedDate, lang = 'en', options = {}, images = {}, tocPages = {}, onRecipePage }) {
  const t = (key, vars) => translate(lang, key, vars)
  const th = TEMPLATES[options.template] || TEMPLATES.fresh
  const s = makeStyles(th)
  const title = (options.title || '').trim() || t('saved.pdf.title')
  const author = (options.author || '').trim()
  const dedication = (options.dedication || '').trim()
  const disclaimer = t('saved.pdf.disclaimer')
  const methodology = ['saved.pdf.method1', 'saved.pdf.method2', 'saved.pdf.method3', 'saved.pdf.method4', 'saved.pdf.method5', 'saved.pdf.method6'].map(k => t(k))
  const footer = `${title} · ${t('keepsake.pdf.footerNote')}`

  return (
    <Document title={title} author={author || 'Old2New'} creator="Old2New" producer="Old2New">
      {/* Cover */}
      <Page size={PAGE_SIZE} style={s.cover}>
        <CoverArt th={th} />
        <View style={s.coverInner}>
          {options.photo ? <Image src={options.photo} style={s.coverPhoto} /> : null}
          <Text style={s.coverKicker}>{t(`keepsake.template.${th.id}.kicker`)}</Text>
          <Text style={s.coverTitle}>{title}</Text>
          {author ? <Text style={s.coverAuthor}>{t('keepsake.pdf.by', { author })}</Text> : null}
        </View>
        <Text style={[s.coverFoot, { bottom: COVER_FOOT_BOTTOM[th.id] }]}>
          {t(recipes.length === 1 ? 'keepsake.pdf.countOne' : 'keepsake.pdf.countOther', { count: recipes.length })} · {generatedDate} · Old2New
        </Text>
      </Page>

      {/* Dedication (optional) */}
      {dedication ? (
        <Page size={PAGE_SIZE} style={s.centerPage}>
          <Text style={s.dedication}>{dedication}</Text>
          <Footer s={s} label={footer} />
        </Page>
      ) : null}

      {/* Table of contents */}
      <Page size={PAGE_SIZE} style={s.page} wrap>
        <Text style={s.h1}>{t('keepsake.pdf.contents')}</Text>
        <View style={s.rule} />
        {recipes.map((recipe, i) => {
          const key = recipeKey(recipe, i)
          const name = recipe.transformedRecipe?.name || recipe.originalName || t('saved.pdf.recipeFallback')
          return (
            <View key={key} style={s.tocRow} wrap={false}>
              <Text style={s.tocNum}>{i + 1}.</Text>
              <Text style={s.tocName}>{name}</Text>
              <View style={s.tocDots} />
              <Text style={s.tocPage}>{tocPages[key] ? String(tocPages[key]) : '00'}</Text>
            </View>
          )
        })}
        <Text style={[s.refText, { marginTop: 18 }]}>{t('keepsake.pdf.contentsNote')}</Text>
        <Footer s={s} label={footer} />
      </Page>

      {recipes.map((recipe, i) => (
        <RecipePage
          key={recipeKey(recipe, i)}
          s={s}
          recipe={recipe}
          index={i}
          image={images[recipeKey(recipe, i)] || null}
          lang={lang}
          footer={footer}
          onRecipePage={onRecipePage}
        />
      ))}

      {/* Sources, methodology and disclaimer (App Store 1.4.1) */}
      <Page size={PAGE_SIZE} style={s.page} wrap>
        <Text style={s.h1}>{t('saved.pdf.sourcesTitle')}</Text>
        <View style={s.rule} />
        <Text style={s.section}>{t('saved.pdf.methodology')}</Text>
        {methodology.map((line, i) => <Text key={i} style={s.refText}>{line}</Text>)}
        <Text style={[s.section, { marginTop: 10 }]}>{t('saved.pdf.goals')}</Text>
        {HEALTH_GOALS.map(g => (
          <Text key={g.id} style={s.refText}><Text style={s.refTitle}>{g.id}: </Text>{g.definition}</Text>
        ))}
        <Text style={[s.section, { marginTop: 10 }]}>{t('saved.pdf.sources')}</Text>
        {HEALTH_SOURCES.map(src => (
          <View key={src.id} style={{ marginBottom: 4 }} wrap={false}>
            <Text style={s.refText}><Text style={s.refTitle}>{src.org}. </Text>{src.title}. {t('saved.pdf.accessed')} {src.accessed}.</Text>
            <Link src={src.url} style={s.refLink}>{src.url}</Link>
          </View>
        ))}
        <Text style={[s.refText, { marginTop: 10 }]}>{disclaimer}</Text>
        <Footer s={s} label={t('saved.pdf.sourcesFooter')} />
      </Page>
    </Document>
  )
}
