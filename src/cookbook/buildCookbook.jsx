import { prepareRecipeImages } from './cookbookImages.js'

// Builds the personal cookbook PDF on the device. Two layout passes so the
// table of contents can show real page numbers (see CookbookPDF.jsx).
// Returns a Blob. No network calls except loading the customer's own food photos.
export async function buildCookbookPdf({ recipes, lang, options, onStage }) {
  const [{ pdf }, { default: CookbookPDF }] = await Promise.all([
    import('@react-pdf/renderer'),
    import('../components/CookbookPDF.jsx'),
  ])
  onStage?.({ stage: 'images', done: 0, total: recipes.length })
  const images = await prepareRecipeImages(recipes, {
    onProgress: (done, total) => onStage?.({ stage: 'images', done, total }),
  })
  const generatedDate = new Date().toLocaleDateString(lang === 'es' ? 'es-US' : 'en-US', { month: 'long', year: 'numeric' })

  onStage?.({ stage: 'layout' })
  const tocPages = {}
  const record = (key, page) => {
    if (!tocPages[key] || page < tocPages[key]) tocPages[key] = page
  }
  const props = { recipes, generatedDate, lang, options }
  // Pass 1: lay out and record where each recipe starts. Photos have a fixed
  // height, so leaving them out gives the same page numbers and uses far less
  // memory (the iPhone WebView was running out on large cookbooks).
  await pdf(<CookbookPDF {...props} images={{}} onRecipePage={record} />).toBlob()
  // Pass 2: same structure, with the photos and the page numbers in the contents.
  return pdf(<CookbookPDF {...props} images={images} tocPages={{ ...tocPages }} />).toBlob()
}

const SETTINGS_KEY = 'old2new_cookbook_settings'

// Title, author, dedication and cover design are remembered on this device.
// The personal photo is never stored.
export function loadCookbookSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
    return {
      template: typeof raw.template === 'string' ? raw.template : 'heirloom',
      title: typeof raw.title === 'string' ? raw.title.slice(0, 80) : '',
      author: typeof raw.author === 'string' ? raw.author.slice(0, 60) : '',
      dedication: typeof raw.dedication === 'string' ? raw.dedication.slice(0, 400) : '',
    }
  } catch {
    return { template: 'heirloom', title: '', author: '', dedication: '' }
  }
}

export function saveCookbookSettings({ template, title, author, dedication }) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ template, title, author, dedication })) } catch {}
}
