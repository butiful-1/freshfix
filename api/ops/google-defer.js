// TEMPORARY owner-only tool (preview deployments only) to give Old2New's first
// Google Play subscriber free months with Google's official deferral, then
// re-sync our records. Remove before release-1.2.0 is merged.
//
//   GET  → dry run: current expiry, state, price and the proposed new date.
//   POST { months: 1-6, expectedExpiryMs } → defers, re-reads from Google and
//        updates google_subscriptions / profile through the normal sync path.
//
// Refuses in production, refuses anyone but the owner account, and never
// returns purchase tokens or email addresses.
import { identify, applyCors } from '../_lib/usage.js'
import { makePlayClient } from '../_lib/googlePlayClient.js'
import { applyGooglePurchase, supabaseAdmin, stripeClient, primaryLineItem } from '../_lib/googleEntitlement.js'

const OWNER_ID = 'dda9b514-a5da-4349-ae1f-bddee9e47ecd'
const CUSTOMER_ID = '00d24e15-6f6b-4d30-8cd7-6a2978cea827'   // first Google Play subscriber

export function addMonthsUtc(ms, months) {
  const d = new Date(ms)
  const day = d.getUTCDate()
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()))
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate()
  out.setUTCDate(Math.min(day, last))
  return out.getTime()
}

function summary(purchase, productId) {
  const item = primaryLineItem(purchase, productId)
  const price = item?.autoRenewingPlan?.recurringPrice
  return {
    state: purchase?.subscriptionState,
    productId: item?.productId,
    expiryTime: item?.expiryTime,
    autoRenewing: item?.autoRenewingPlan?.autoRenewEnabled ?? null,
    recurringPrice: price ? `${price.units || 0}.${String(Math.round((price.nanos || 0) / 1e7)).padStart(2, '0')} ${price.currencyCode}` : null,
    priceChangeState: item?.autoRenewingPlan?.priceChangeDetails?.priceChangeState || null,
    latestOrderId: purchase?.latestOrderId ? purchase.latestOrderId.replace(/\d{4}(?=\.\.|$)/, '****') : null,
    regionCode: purchase?.regionCode,
    testPurchase: !!purchase?.testPurchase,
  }
}

export default async function handler(req, res) {
  applyCors(req, res, 'GET, POST, OPTIONS')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (process.env.VERCEL_ENV === 'production') return res.status(404).json({ error: 'Not found' })

  const who = await identify(req)
  if (who.error) return res.status(who.error.status).json(who.error.body)
  if (who.user?.id !== OWNER_ID) return res.status(403).json({ error: 'Owner only' })

  const admin = supabaseAdmin()
  const { data: rows, error } = await admin.from('google_subscriptions')
    .select('purchase_token, product_id, status, expires_at, updated_at').eq('user_id', CUSTOMER_ID)
  if (error) return res.status(500).json({ error: error.message })
  const live = (rows || []).filter(r => r.product_id === 'old2new_plus_monthly').sort((a, b) => String(b.expires_at).localeCompare(String(a.expires_at)))[0]
  if (!live) return res.status(404).json({ error: 'No Plus subscription row for the customer', rows: (rows || []).length })

  const play = makePlayClient()
  const before = await play.getSubscription(live.purchase_token)
  const now = summary(before, live.product_id)
  const expiryMs = Date.parse(now.expiryTime)
  const months = Math.min(6, Math.max(1, Number(req.body?.months || req.query?.months || 3)))
  const proposedMs = addMonthsUtc(expiryMs, months)
  const { data: profile } = await admin.from('profiles').select('plan, entitlement_source, swaps_used, swaps_month').eq('id', CUSTOMER_ID).maybeSingle()

  const report = {
    database: { status: live.status, expires_at: live.expires_at, updated_at: live.updated_at },
    google: now,
    profile,
    proposal: { months, currentExpiry: now.expiryTime, newExpiry: new Date(proposedMs).toISOString(), expectedExpiryMs: expiryMs, desiredExpiryMs: proposedMs },
  }
  if (req.method === 'GET') return res.json({ dryRun: true, ...report })

  if (req.method !== 'POST') return res.status(405).end()
  // Read-only unless Kim has approved the change and the switch is set on purpose.
  if (process.env.OPS_GOOGLE_DEFER_WRITE !== 'approved') {
    return res.status(403).json({ error: 'Read-only: billing changes are locked until approved.', ...report })
  }
  if (String(req.body?.expectedExpiryMs) !== String(expiryMs)) {
    return res.status(409).json({ error: 'Expiry changed since the dry run; run the dry run again.', ...report })
  }
  if (now.state !== 'SUBSCRIPTION_STATE_ACTIVE' || now.testPurchase) {
    return res.status(409).json({ error: 'Subscription is not an active real purchase.', ...report })
  }
  await play.defer(live.product_id, live.purchase_token, expiryMs, proposedMs)
  const after = await play.getSubscription(live.purchase_token)
  const synced = await applyGooglePurchase({ admin, stripe: stripeClient(), play, purchaseToken: live.purchase_token, purchase: after, requestingUserId: CUSTOMER_ID })
  const { data: profileAfter } = await admin.from('profiles').select('plan, entitlement_source').eq('id', CUSTOMER_ID).maybeSingle()
  console.log('[ops/google-defer] deferred', JSON.stringify({ months, from: now.expiryTime, to: summary(after, live.product_id).expiryTime }))
  return res.json({ deferred: true, before: now, after: summary(after, live.product_id), plan: synced?.plan ?? null, profileAfter })
}
