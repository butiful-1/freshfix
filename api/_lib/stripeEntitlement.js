// What a Stripe subscription currently grants, and how that is applied to a
// profile. Shared by /api/verify-session (the browser returning from Checkout)
// and /api/webhook (Stripe's own events) so both make the same decision:
//
//   • a plan is granted only while Stripe says the subscription is live
//     ('active' or 'trialing'). A customer who turned off renewal is still
//     'active' until the period they paid for ends, so paid-through access is
//     honored; once it ends the status is 'canceled' and nothing is granted.
//   • the plan comes from the subscription's price, not from anything the
//     browser sent.
//   • usage is reset only when the plan actually moves up a tier, so reopening
//     an old link or a duplicate event never hands out a fresh allowance.
import {
  activeApplePlanForUser, activeGooglePlanForUser, liveStripePlanForEmail,
  nextProfileForStripe, stripePriceToPlanMap, writeProfilePlan, isPaidPlan,
} from './entitlement.js'

export const STRIPE_LIVE_STATUSES = ['active', 'trialing']

export function subscriptionIsLive(sub) {
  return !!sub && STRIPE_LIVE_STATUSES.includes(sub.status)
}

// The plan a subscription's price maps to; the metadata written at checkout is
// only a fallback for subscriptions created before price ids were mapped.
export function planForSubscription(sub, env = process.env) {
  const map = stripePriceToPlanMap(env)
  for (const item of sub?.items?.data || []) {
    const plan = map[item.price?.id]
    if (plan) return plan
  }
  const meta = sub?.metadata?.plan
  return isPaidPlan(meta) ? meta : null
}

async function reconcile(admin, userId, stripePlan) {
  const { data: profile, error } = await admin.from('profiles').select('plan, entitlement_source').eq('id', userId).maybeSingle()
  if (error) throw error
  if (!profile) return { plan: null, missingProfile: true }
  const applePlan = await activeApplePlanForUser(admin, userId).catch(() => null)
  const googlePlan = await activeGooglePlanForUser(admin, userId).catch(() => null)
  const next = nextProfileForStripe(profile, { stripePlan, applePlan, googlePlan })
  const changed = profile.plan !== next.plan || (profile.entitlement_source || null) !== (next.entitlement_source || null)
  if (changed || next.resetUsage) await writeProfilePlan(admin, userId, next)
  return { ...next, changed }
}

// A live subscription grants its plan (highest tier across stores still wins).
export function grantStripePlan(admin, userId, plan) {
  return reconcile(admin, userId, plan)
}

// A subscription ended: fall back to whatever else is still live — another
// Stripe subscription on the same email, Apple, Google — otherwise free.
export async function endStripePlan(admin, stripe, userId, email, env = process.env) {
  let live = null
  try { live = await liveStripePlanForEmail(stripe, email, stripePriceToPlanMap(env)) } catch (e) {
    console.error('[stripe] live subscription lookup failed:', e.message)
    throw e
  }
  return reconcile(admin, userId, live)
}

// Finds the account for an email. Pages through every user (the previous
// single-page lookup stopped finding people once there were more than 50).
export async function findUserIdByEmail(admin, email, { perPage = 1000, maxPages = 50 } = {}) {
  const want = String(email || '').trim().toLowerCase()
  if (!want) return null
  for (let page = 1; page <= maxPages; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage })
    if (error) throw error
    const users = data?.users || []
    const hit = users.find(u => String(u.email || '').toLowerCase() === want)
    if (hit) return hit.id
    if (users.length < perPage) return null
  }
  return null
}
