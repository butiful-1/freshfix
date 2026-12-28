// Recipe links (1.2.0). Old2New cannot open web or social-media links: the
// model only sees the text of the link, so a pasted link would produce a guessed
// recipe and use a Recipe Upgrade. Facebook, Instagram, TikTok and similar sites
// also block automated reading, and video recipes have no text to read.
//
// When the box holds a link and little else, the app asks the customer to paste
// the recipe itself. Checked in the app (before anything is sent) and again on
// the server (before the allowance is touched). Used by src/App.jsx and
// api/transform.js.

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|app|co|io|me|tv|ly|gl|be|us|recipes|kitchen|food)\/[^\s<>"]*/gi

const SOCIAL_HOSTS = [
  'facebook.com', 'fb.com', 'fb.watch', 'instagram.com', 'tiktok.com', 'youtube.com', 'youtu.be',
  'pinterest.com', 'pin.it', 'x.com', 'twitter.com', 'threads.net', 'snapchat.com', 'reddit.com',
]

// Words that are left once links are removed must amount to a recipe or a dish
// name. "Chicken pot pie https://…" is fine; a bare link is not.
export const MIN_TEXT_WITH_LINK = 12

export function findLinks(text) {
  return String(text || '').match(URL_RE) || []
}

function hostOf(link) {
  try {
    const u = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`)
    return u.hostname.replace(/^www\.|^m\.|^web\./, '').toLowerCase()
  } catch {
    return ''
  }
}

export function isSocialLink(link) {
  const host = hostOf(link)
  return SOCIAL_HOSTS.some(h => host === h || host.endsWith(`.${h}`))
}

// Returns null when the text can be transformed, or { code, social } when it is
// only a link (or links) without the recipe itself.
export function linkOnlyProblem(text) {
  const links = findLinks(text)
  if (!links.length) return null
  const rest = String(text).replace(URL_RE, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  if (rest.replace(/\s/g, '').length >= MIN_TEXT_WITH_LINK) return null
  return { code: 'link_only', social: links.some(isSocialLink) }
}
