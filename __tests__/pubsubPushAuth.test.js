// OIDC-authenticated Pub/Sub push for Google Play notifications: only a token
// signed by Google for our endpoint and our push service account is accepted.
import { describe, it, expect, beforeEach } from 'vitest'
import { generateKeyPairSync, createSign } from 'node:crypto'
import { verifyPubsubPush, resetPushKeyCache } from '../api/_lib/pubsubPushAuth.js'

const AUD = 'https://old2new.app/api/google/notifications'
const SA = 'old2new-play-billing@old2new-500713.iam.gserviceaccount.com'
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }
const fetchImpl = async () => ({ ok: true, json: async () => ({ keys: [jwk] }) })
const now = Date.parse('2027-01-01T00:00:00Z')

function token(claims = {}, header = {}, key = privateKey) {
  const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...header })).toString('base64url')
  const c = Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: AUD, email: SA, email_verified: true, iat: now / 1000, exp: now / 1000 + 3600, ...claims })).toString('base64url')
  const s = createSign('RSA-SHA256').update(`${h}.${c}`).sign(key).toString('base64url')
  return `Bearer ${h}.${c}.${s}`
}
const check = (auth) => verifyPubsubPush(auth, { audience: AUD, allowedEmails: [SA], fetchImpl, now })

beforeEach(() => resetPushKeyCache())

describe('/api/google/notifications with authenticated push', () => {
  it('accepts a Google-signed push without the URL token, and still refuses a bad one', async () => {
    const { makeHandler } = await import('../api/google/notifications.js')
    const env = { GOOGLE_PLAY_RTDN_TOKEN: 'secret', __fetch: fetchImpl }
    const h = makeHandler({ play: {}, admin: {}, stripe: null, env })
    const body = { message: { messageId: 'm1', data: Buffer.from(JSON.stringify({ packageName: 'app.old2new.twa', testNotification: { version: '1.0' } })).toString('base64') } }
    const mk = () => { const r = { statusCode: 200, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this }, end() { return this } }; return r }
    const realNow = Date.now; Date.now = () => now
    try {
      let r = mk(); await h({ method: 'POST', headers: { authorization: token() }, query: {}, url: '/api/google/notifications', body }, r)
      expect(r.statusCode).toBe(200); expect(r.body.test).toBe(true)
      r = mk(); await h({ method: 'POST', headers: { authorization: token({ aud: 'https://evil.example/' }) }, query: {}, url: '/api/google/notifications', body }, r)
      expect(r.statusCode).toBe(401)
    } finally { Date.now = realNow }
  })
})

describe('verifyPubsubPush', () => {
  it('accepts a valid Google-signed push token', async () => {
    expect(await check(token())).toEqual({ ok: true, email: SA })
  })
  it('rejects everything else', async () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
    expect((await check(undefined)).reason).toBe('no_token')
    expect((await check(token({}, {}, other))).reason).toBe('signature')
    expect((await check(token({ aud: 'https://evil.example/' }))).reason).toBe('audience')
    expect((await check(token({ email: 'someone@else.iam.gserviceaccount.com' }))).reason).toBe('email')
    expect((await check(token({ email_verified: false }))).reason).toBe('email')
    expect((await check(token({ iss: 'https://evil.example' }))).reason).toBe('issuer')
    expect((await check(token({ exp: now / 1000 - 3600 }))).reason).toBe('expired')
    expect((await check(token({}, { kid: 'nope' }))).reason).toBe('unknown_key')
    expect((await check(token({}, { alg: 'none' }))).reason).toBe('alg')
  })
})
