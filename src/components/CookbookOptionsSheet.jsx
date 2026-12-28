import { useMemo, useRef, useState } from 'react'
import { useI18n } from '../i18n/index.jsx'
import { fileToJpegDataUrl } from '../cookbook/cookbookImages.js'
import { loadCookbookSettings, saveCookbookSettings } from '../cookbook/buildCookbook.jsx'
import { pickerEntries, filterEntries, setMany } from '../cookbook/recipePicker.js'

const TEMPLATE_SWATCHES = {
  heirloom: { bg: '#FBF6EC', ink: '#3B2A20', accent: '#7A3E2B', font: 'Georgia, "Times New Roman", serif' },
  fresh:    { bg: '#FFFFFF', ink: '#14281A', accent: '#15803D', font: 'var(--font)' },
  country:  { bg: '#FFF9EC', ink: '#3A2418', accent: '#A63A2E', font: 'Georgia, "Times New Roman", serif' },
}

// Personal cookbook options (members). Title, author, dedication and cover are
// remembered on this device; the photo is read locally and never uploaded.
export default function CookbookOptionsSheet({ recipes = [], busy, progress, error, onMake, onClose }) {
  const { t } = useI18n()
  const saved = loadCookbookSettings()
  const entries = useMemo(() => pickerEntries(recipes, t('saved.pdf.recipeFallback')), [recipes, t])
  const [selected, setSelected] = useState(() => new Set(entries.map(e => e.key)))   // everything starts chosen
  const [query, setQuery] = useState('')
  const shown = useMemo(() => filterEntries(entries, query), [entries, query])
  const searching = query.trim().length > 0
  const selectedCount = selected.size
  const toggle = (key) => setSelected(prev => setMany(prev, [key], !prev.has(key)))
  const [template, setTemplate] = useState(saved.template in TEMPLATE_SWATCHES ? saved.template : 'heirloom')
  const [title, setTitle] = useState(saved.title)
  const [author, setAuthor] = useState(saved.author)
  const [dedication, setDedication] = useState(saved.dedication)
  const [photo, setPhoto] = useState(null)
  const [photoErr, setPhotoErr] = useState('')
  const fileRef = useRef(null)

  async function handlePhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoErr('')
    const dataUrl = await fileToJpegDataUrl(file)
    if (dataUrl) setPhoto(dataUrl)
    else setPhotoErr(t('keepsake.sheet.photoError'))
  }

  function make() {
    if (selectedCount === 0) return
    const opts = { template, title: title.trim(), author: author.trim(), dedication: dedication.trim() }
    saveCookbookSettings(opts)
    onMake({ ...opts, photo, selectedKeys: Array.from(selected) })
  }

  // One readable line for what is happening right now (also announced to screen readers).
  const stage = progress?.stage
  const pct = stage === 'images' && progress.total ? Math.round((progress.done / progress.total) * 70)
    : stage === 'layout' ? 80 : stage === 'saving' ? 95 : 0
  const stageText = stage === 'images' ? t('keepsake.sheet.preparing', { done: progress.done, total: progress.total })
    : stage === 'layout' ? t('keepsake.sheet.laying')
    : stage === 'saving' ? t('keepsake.progress.saving') : t('keepsake.progress.starting')

  const label = { display: 'block', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }
  const input = { width: '100%', minHeight: 48, fontSize: 17, padding: '10px 12px', borderRadius: 12, border: '1.5px solid var(--gray-300)', fontFamily: 'var(--font)', color: 'var(--text-primary)', background: 'white' }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="keepsake-title">
      <div className="modal-sheet" style={{ maxHeight: '92vh', overflowY: 'auto' }}>
        <div className="modal-handle" />
        <h2 id="keepsake-title" style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6 }}>📖 {t('keepsake.sheet.title')}</h2>
        <p style={{ fontSize: 16, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 18 }}>{t('keepsake.sheet.intro')}</p>

        <fieldset style={{ border: 'none', marginBottom: 18 }}>
          <legend style={label}>{t('keepsake.sheet.cover')}</legend>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {Object.entries(TEMPLATE_SWATCHES).map(([id, sw]) => {
              const selected = template === id
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setTemplate(id)}
                  data-testid={`keepsake-template-${id}`}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', minHeight: 72,
                    padding: 10, borderRadius: 14, cursor: 'pointer', fontFamily: 'var(--font)',
                    border: `2px solid ${selected ? 'var(--green-dark)' : 'var(--gray-300)'}`,
                    background: selected ? 'var(--green-bg)' : 'white',
                  }}
                >
                  <span aria-hidden="true" style={{
                    width: 46, height: 58, flexShrink: 0, borderRadius: 4, background: sw.bg,
                    border: `3px ${id === 'heirloom' ? 'double' : 'solid'} ${sw.accent}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: sw.font, fontWeight: 700, color: sw.ink, fontSize: 15,
                  }}>Aa</span>
                  <span>
                    <span style={{ display: 'block', fontSize: 17, fontWeight: 700, color: 'var(--text-primary)' }}>{t(`keepsake.template.${id}.name`)}</span>
                    <span style={{ display: 'block', fontSize: 15, color: 'var(--text-secondary)' }}>{t(`keepsake.template.${id}.desc`)}</span>
                  </span>
                  {selected && <span aria-hidden="true" style={{ marginLeft: 'auto', color: 'var(--green-dark)', fontWeight: 800, fontSize: 20 }}>✓</span>}
                </button>
              )
            })}
          </div>
        </fieldset>

        <div style={{ marginBottom: 14 }}>
          <label htmlFor="keepsake-book-title" style={label}>{t('keepsake.sheet.bookTitle')}</label>
          <input id="keepsake-book-title" style={input} maxLength={80} value={title} placeholder={t('keepsake.sheet.bookTitlePlaceholder')} onChange={e => setTitle(e.target.value)} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label htmlFor="keepsake-author" style={label}>{t('keepsake.sheet.author')}</label>
          <input id="keepsake-author" style={input} maxLength={60} value={author} placeholder={t('keepsake.sheet.authorPlaceholder')} onChange={e => setAuthor(e.target.value)} />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label htmlFor="keepsake-dedication" style={label}>{t('keepsake.sheet.dedication')}</label>
          <textarea id="keepsake-dedication" rows={3} style={{ ...input, resize: 'vertical' }} maxLength={400} value={dedication} placeholder={t('keepsake.sheet.dedicationPlaceholder')} onChange={e => setDedication(e.target.value)} />
        </div>

        <div style={{ marginBottom: 18 }}>
          <span style={label}>{t('keepsake.sheet.photo')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {photo && <img src={photo} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--gray-300)' }} />}
            <button type="button" className="btn btn-outline" style={{ width: 'auto', minHeight: 48, fontSize: 16, padding: '10px 16px' }} onClick={() => fileRef.current?.click()}>
              📷 {photo ? t('keepsake.sheet.photoChange') : t('keepsake.sheet.photoAdd')}
            </button>
            {photo && (
              <button type="button" className="btn btn-ghost" style={{ width: 'auto', minHeight: 48, fontSize: 16 }} onClick={() => setPhoto(null)}>
                {t('keepsake.sheet.photoRemove')}
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/heic,image/heif,image/webp" style={{ display: 'none' }} onChange={handlePhoto} />
          </div>
          {photoErr && <p role="alert" style={{ fontSize: 15, color: 'var(--red)', marginTop: 6 }}>{photoErr}</p>}
          <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>🔒 {t('keepsake.sheet.photoPrivacy')}</p>
        </div>

        {/* Choose recipes */}
        <section aria-labelledby="keepsake-pick-title" style={{ marginBottom: 18 }}>
          <h3 id="keepsake-pick-title" style={{ ...label, fontSize: 18, marginBottom: 8 }}>{t('keepsake.pick.title')}</h3>
          <p role="status" aria-live="polite" data-testid="keepsake-count" style={{ fontSize: 18, fontWeight: 800, color: selectedCount === 0 ? 'var(--red)' : 'var(--green-dark)', marginBottom: 10 }}>
            {t('keepsake.pick.count', { selected: selectedCount, total: entries.length })}
          </p>
          <label htmlFor="keepsake-search" style={{ ...label, fontSize: 15, fontWeight: 600 }}>{t('keepsake.pick.searchLabel')}</label>
          <input
            id="keepsake-search" type="search" style={{ ...input, marginBottom: 10 }}
            value={query} placeholder={t('keepsake.pick.search')} autoComplete="off" disabled={busy}
            onChange={e => setQuery(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
            <button type="button" className="btn btn-outline" data-testid="keepsake-select-all" disabled={busy || shown.length === 0}
              style={{ flex: 1, minHeight: 52, fontSize: 17, padding: '8px 10px' }}
              onClick={() => setSelected(prev => setMany(prev, shown.map(e => e.key), true))}>
              {searching ? t('keepsake.pick.selectShown') : t('keepsake.pick.selectAll')}
            </button>
            <button type="button" className="btn btn-outline" data-testid="keepsake-deselect-all" disabled={busy || shown.length === 0}
              style={{ flex: 1, minHeight: 52, fontSize: 17, padding: '8px 10px' }}
              onClick={() => setSelected(prev => setMany(prev, shown.map(e => e.key), false))}>
              {searching ? t('keepsake.pick.deselectShown') : t('keepsake.pick.deselectAll')}
            </button>
          </div>
          <div role="group" aria-label={t('keepsake.pick.title')} data-testid="keepsake-list"
            style={{ maxHeight: 300, overflowY: 'auto', border: '1.5px solid var(--gray-300)', borderRadius: 12, background: 'white', WebkitOverflowScrolling: 'touch' }}>
            {shown.length === 0 && (
              <p style={{ fontSize: 16, color: 'var(--text-secondary)', padding: 16 }}>{t('keepsake.pick.noMatches', { query: query.trim() })}</p>
            )}
            {shown.map(e => {
              const on = selected.has(e.key)
              return (
                <label key={e.key} data-testid="keepsake-row"
                  style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 60, padding: '10px 14px', borderBottom: '1px solid var(--gray-200)', cursor: busy ? 'default' : 'pointer', background: on ? 'var(--green-bg)' : 'white' }}>
                  <input type="checkbox" checked={on} disabled={busy} onChange={() => toggle(e.key)}
                    style={{ width: 30, height: 30, flexShrink: 0, accentColor: 'var(--green-dark)' }} />
                  <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3, overflowWrap: 'anywhere' }}>{e.title}</span>
                </label>
              )
            })}
          </div>
          {selectedCount === 0 && <p role="alert" style={{ fontSize: 16, color: 'var(--red)', marginTop: 8, fontWeight: 600 }}>{t('keepsake.pick.none')}</p>}
        </section>

        {busy && (
          <div role="status" aria-live="polite" data-testid="keepsake-progress" style={{ marginBottom: 14, padding: 14, borderRadius: 12, background: 'var(--green-bg)', border: '1.5px solid var(--green-dark)' }}>
            <p style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8 }}>{stageText}</p>
            <div aria-hidden="true" style={{ height: 14, borderRadius: 7, background: 'white', overflow: 'hidden', border: '1px solid var(--gray-300)' }}>
              <div style={{ width: `${Math.max(pct, 4)}%`, height: '100%', background: 'var(--green-dark)', transition: 'width .4s' }} />
            </div>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.45 }}>{t('keepsake.progress.keepOpen')}</p>
          </div>
        )}
        {error && !busy && (
          <p role="alert" data-testid="keepsake-error" style={{ fontSize: 16, color: 'var(--red)', fontWeight: 600, lineHeight: 1.45, marginBottom: 12 }}>{error}</p>
        )}

        <button type="button" className="btn btn-primary" style={{ width: '100%', minHeight: 56, fontSize: 19 }} disabled={busy || selectedCount === 0} onClick={make} data-testid="keepsake-make">
          {busy
            ? <><div className="spinner" /> {stageText}</>
            : (error ? t('keepsake.sheet.tryAgain') : (selectedCount === 1 ? t('keepsake.sheet.makeOne') : t('keepsake.sheet.makeCount', { count: selectedCount })))}
        </button>
        <button type="button" className="btn btn-ghost" style={{ width: '100%', marginTop: 8, minHeight: 52, fontSize: 17 }} disabled={busy} onClick={onClose}>
          {t('keepsake.sheet.cancel')}
        </button>
      </div>
    </div>
  )
}
