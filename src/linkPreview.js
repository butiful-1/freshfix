// Open Graph page for link-preview crawlers (used by /middleware.js).
// Facebook, iMessage, WhatsApp, X, etc. do not run JavaScript, so when their
// crawler asks for /recipe/<id> it gets this small HTML page with that recipe's
// title, description and photo. Recipe data comes from loadPublicRecipe:
// display fields only, one recipe by link id, read on the server.
import { loadPublicRecipe, publicDescription, publicRecipeUrl } from './publicRecipe.js'

export const CRAWLER_UA = /facebookexternalhit|facebot|meta-externalagent|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegram|pinterest\/|googlebot|bingbot|duckduckbot|applebot|embedly|iframely|quora|outbrain|prerender|semrushbot|ahrefsbot|yandexbot|skypeuripreview|redditbot|mastodon/i

export const FALLBACK_IMAGE = 'https://old2new.app/og-image.png'

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function ogHtml({ title, description, imageUrl, imageAlt, recipeUrl, lang = 'en' }) {
  return `<!doctype html><html lang="${lang === 'es' ? 'es' : 'en'}"><head>
<meta charset="UTF-8"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"/>
<link rel="canonical" href="${esc(recipeUrl)}"/>
<meta property="og:site_name" content="Old2New Healthy Recipes"/>
<meta property="og:type" content="article"/>
<meta property="og:locale" content="${lang === 'es' ? 'es_US' : 'en_US'}"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(description)}"/>
<meta property="og:url" content="${esc(recipeUrl)}"/>
<meta property="og:image" content="${esc(imageUrl)}"/>
<meta property="og:image:secure_url" content="${esc(imageUrl)}"/>
<meta property="og:image:alt" content="${esc(imageAlt)}"/>
<meta property="og:image:width" content="1024"/>
<meta property="og:image:height" content="1024"/>
<meta property="fb:app_id" content="880980702336932"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${esc(title)}"/>
<meta name="twitter:description" content="${esc(description)}"/>
<meta name="twitter:image" content="${esc(imageUrl)}"/>
<meta name="twitter:image:alt" content="${esc(imageAlt)}"/>
</head><body><p><a href="${esc(recipeUrl)}">${esc(title)}</a></p></body></html>`
}

// Preview fields for one link id. Unknown, private or stopped links get the
// generic Old2New card — they never reveal that a recipe exists.
export async function previewFor(recipeId, { env = process.env, fetchImpl = fetch } = {}) {
  const recipeUrl = publicRecipeUrl(recipeId)
  const recipe = await loadPublicRecipe(recipeId, {
    url: env.SUPABASE_URL || env.VITE_SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY, fetchImpl,
  })
  if (!recipe) {
    return {
      title: 'Old2New Healthy Recipes',
      description: 'Same comfort. Made new. Turn old comfort recipes into healthier new favorites.',
      imageUrl: FALLBACK_IMAGE, imageAlt: 'Old2New Healthy Recipes', recipeUrl, found: false,
    }
  }
  const name = recipe.transformedRecipe.name || (recipe.language === 'es' ? 'Receta saludable' : 'Healthy recipe')
  return {
    title: `${name} | Old2New`,
    description: publicDescription(recipe),
    imageUrl: recipe.imageUrl || FALLBACK_IMAGE,
    imageAlt: name,
    recipeUrl,
    lang: recipe.language,
    found: true,
  }
}

const RECIPE_PATH = /^\/recipe\/([0-9a-f-]{36})\/?$/i

// Returns a Response for crawler requests to /recipe/<id>, or undefined to let
// the request continue to the app.
export async function handlePreviewRequest(request, opts = {}) {
  const url = new URL(request.url)
  const match = url.pathname.match(RECIPE_PATH)
  if (!match) return undefined
  if (!CRAWLER_UA.test(request.headers.get('user-agent') || '')) return undefined
  let preview
  try {
    preview = await previewFor(match[1].toLowerCase(), opts)
  } catch {
    preview = await previewFor('', opts)
  }
  return new Response(ogHtml(preview), {
    status: 200,
    headers: {
      'content-type': 'text/html;charset=UTF-8',
      // Short cache so a stopped link stops previewing soon after.
      'cache-control': 'public, max-age=0, s-maxage=60',
      'x-robots-tag': 'noindex',
    },
  })
}
