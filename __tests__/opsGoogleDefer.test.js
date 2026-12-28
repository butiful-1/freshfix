// Temporary owner tool for the first subscriber's free months (preview only).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fakeSupabase, mockRes } from './helpers/usageFakes.js'

const ENV = { ...process.env }
const OWNER = { id: 'dda9b514-a5da-4349-ae1f-bddee9e47ecd', email: 'owner@example.com' }
const OTHER = { id: '11111111-1111-4111-8111-111111111111', email: 'x@example.com' }
let db
beforeEach(() => {
  vi.resetModules()
  process.env = { ...ENV, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-test' }
  db = fakeSupabase({ users: { 'tok-owner': OWNER, 'tok-other': OTHER }, profiles: {} })
  vi.doMock('@supabase/supabase-js', () => ({ createClient: () => db.client }))
})
afterEach(() => { process.env = ENV; vi.restoreAllMocks() })

const call = async (token, env = {}) => {
  Object.assign(process.env, env)
  const handler = (await import('../api/ops/google-defer.js')).default
  const res = mockRes()
  await handler({ method: 'GET', headers: { authorization: `Bearer ${token}` }, query: {} }, res)
  return res
}

describe('ops/google-defer', () => {
  it('adds calendar months in UTC, keeping the renewal time and clamping month ends', async () => {
    const { addMonthsUtc } = await import('../api/ops/google-defer.js')
    expect(new Date(addMonthsUtc(Date.parse('2027-01-22T23:32:10.000Z'), 3)).toISOString()).toBe('2027-04-22T23:32:10.000Z')
    expect(new Date(addMonthsUtc(Date.parse('2027-01-31T10:00:00.000Z'), 1)).toISOString()).toBe('2027-02-28T10:00:00.000Z')
  })
  it('does nothing in production', async () => {
    expect((await call('tok-owner', { VERCEL_ENV: 'production' })).statusCode).toBe(404)
  })
  it('refuses to change billing unless the write switch is set', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync(new URL('../api/ops/google-defer.js', import.meta.url), 'utf8')
    const lock = src.indexOf("OPS_GOOGLE_DEFER_WRITE !== 'approved'")
    expect(lock).toBeGreaterThan(0)
    expect(lock).toBeLessThan(src.indexOf('play.defer('))
  })
  it('answers only the owner account', async () => {
    expect((await call('tok-other', { VERCEL_ENV: 'preview' })).statusCode).toBe(403)
  })
})
