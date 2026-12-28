// Lost-recipe recovery (1.2.0).
//
// A transformation is counted when the server finishes it and the connection
// still looks open. A customer's phone or Wi-Fi can drop while the platform's
// edge keeps that connection open, so the recipe is counted but never arrives.
// To make that harmless, a counted recipe is kept for RECOVERY_TTL_HOURS, tied
// to the signed-in account and to the one tap of "Transform" that asked for it
// (a random recoveryId the app sends). If the app loses the answer, it asks for
// it back with that id. Getting it back never starts a new generation and
// never uses another Recipe Upgrade.
//
// Storage: public.transform_results (migration 011). Service role only; no
// customer can read it directly. Rows older than the TTL are never served and
// are removed (for every account) each time a new recipe is stored. If the table is not installed yet,
// everything here quietly does nothing (the transformation itself still works).
import { adminClient, identify, isUuid } from './usage.js'

export const RECOVERY_TTL_HOURS = 24

const tableMissing = (error) =>
  error?.code === '42P01' || error?.code === 'PGRST205' || /transform_results/.test(`${error?.message || ''}`) && /does not exist|could not find/i.test(`${error?.message || ''}`)

// Keeps a delivered (counted) recipe so a lost answer can be fetched again.
export async function keepForRecovery({ userId, recoveryId, result, admin = adminClient(), now = Date.now() }) {
  if (!admin || !isUuid(userId) || !isUuid(recoveryId) || !result) return false
  try {
    const { error } = await admin.from('transform_results')
      .upsert({ user_id: userId, recovery_id: recoveryId, result, created_at: new Date(now).toISOString() }, { onConflict: 'user_id,recovery_id' })
    if (error) {
      if (!tableMissing(error)) console.error('[transform] recovery store failed:', error.message)
      return false
    }
    // Housekeeping: nothing is kept past the TTL, for any account (indexed on created_at).
    const cutoff = new Date(now - RECOVERY_TTL_HOURS * 3600_000).toISOString()
    await admin.from('transform_results').delete().lt('created_at', cutoff)
    return true
  } catch (e) {
    console.error('[transform] recovery store failed:', e.message)
    return false
  }
}

// GET /api/transform?recover=<recoveryId> — the signed-in owner gets the
// recipe back. 404 while it is not (or no longer) available.
export async function handleRecover(req, res, { admin = adminClient(), now = Date.now() } = {}) {
  const recoveryId = (req.query && req.query.recover) || new URL(req.url || '/', 'http://x').searchParams.get('recover')
  if (!isUuid(recoveryId)) return res.status(400).json({ error: 'Invalid request.', code: 'bad_recover' })
  if (!admin) return res.status(503).json({ error: 'This service is temporarily unavailable.', code: 'not_configured' })
  const who = await identify(req, admin)
  if (who.error) return res.status(who.error.status).json(who.error.body)
  if (!who.user) return res.status(401).json({ error: 'Please sign in again.', code: 'auth_required' })
  const cutoff = new Date(now - RECOVERY_TTL_HOURS * 3600_000).toISOString()
  const { data, error } = await admin.from('transform_results').select('result, created_at')
    .eq('user_id', who.user.id).eq('recovery_id', recoveryId).gte('created_at', cutoff).maybeSingle()
  if (error && !tableMissing(error)) {
    console.error('[transform] recovery read failed:', error.message)
    return res.status(503).json({ error: 'Please try again.', code: 'recover_unavailable' })
  }
  res.setHeader?.('Cache-Control', 'no-store')
  if (!data?.result) return res.status(404).json({ error: 'Not ready.', code: 'not_found' })
  console.log('[transform] recovered a delivered recipe (no new upgrade used)')
  return res.status(200).json({ ...data.result, recovered: true })
}
