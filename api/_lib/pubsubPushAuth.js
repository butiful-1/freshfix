// Verifies the Google-signed OIDC token that Cloud Pub/Sub attaches to
// authenticated push requests (Authorization: Bearer <JWT>). This lets the
// Real-time developer notifications push subscription authenticate without a
// shared secret in its URL.
//
// Accepted only if: RS256 signature by one of Google's current keys, issuer
// accounts.google.com, audience = our endpoint URL, not expired, and the
// email is the push service account we configured (verified email).
import { createPublicKey, createVerify } from 'node:crypto'

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com']
let keyCache = { keys: null, fetchedAt: 0 }

function b64urlJson(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
}

async function googleKeys(fetchImpl) {
  if (keyCache.keys && Date.now() - keyCache.fetchedAt < 60 * 60 * 1000) return keyCache.keys
  const res = await fetchImpl(CERTS_URL)
  if (!res.ok) throw new Error(`certs ${res.status}`)
  const { keys } = await res.json()
  keyCache = { keys, fetchedAt: Date.now() }
  return keys
}

export function resetPushKeyCache() { keyCache = { keys: null, fetchedAt: 0 } }

// Returns { ok: true, email } or { ok: false, reason }.
export async function verifyPubsubPush(authorization, { audience, allowedEmails, fetchImpl = fetch, now = Date.now() } = {}) {
  const m = /^Bearer\s+([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(String(authorization || ''))
  if (!m) return { ok: false, reason: 'no_token' }
  if (!audience || !allowedEmails?.length) return { ok: false, reason: 'not_configured' }
  let header, claims
  try { header = b64urlJson(m[1]); claims = b64urlJson(m[2]) } catch { return { ok: false, reason: 'malformed' } }
  if (header.alg !== 'RS256' || !header.kid) return { ok: false, reason: 'alg' }

  let keys
  try { keys = await googleKeys(fetchImpl) } catch { return { ok: false, reason: 'certs_unavailable' } }
  const jwk = keys.find(k => k.kid === header.kid)
  if (!jwk) return { ok: false, reason: 'unknown_key' }
  const verifier = createVerify('RSA-SHA256')
  verifier.update(`${m[1]}.${m[2]}`)
  const valid = verifier.verify(createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(m[3], 'base64url'))
  if (!valid) return { ok: false, reason: 'signature' }

  const t = Math.floor(now / 1000)
  if (!ISSUERS.includes(claims.iss)) return { ok: false, reason: 'issuer' }
  if (claims.aud !== audience) return { ok: false, reason: 'audience' }
  if (!(claims.exp > t - 60) || (claims.iat && claims.iat > t + 300)) return { ok: false, reason: 'expired' }
  if (!claims.email_verified || !allowedEmails.includes(String(claims.email || '').toLowerCase())) return { ok: false, reason: 'email' }
  return { ok: true, email: claims.email }
}
