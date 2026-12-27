// Monthly recipe allowances — one source for the server (api/_lib/usage.js,
// which enforces them) and the app (which only displays them).
//
// The owner's raised allowance is keyed by USER ID, which never changes, so it
// survives an email change (account recovery: kim@butiful.info →
// shopbutiful@gmail.com, 2026-12). The old email key is kept so nothing changes
// for app versions or code paths that only know the email.

export const PLAN_LIMITS = { free: 5, wellness: 50, family: 150 }

const INTERNAL_LIMITS_BY_USER_ID = {
  'dda9b514-a5da-4349-ae1f-bddee9e47ecd': 250, // Kim (owner test account)
}
const INTERNAL_LIMITS_BY_EMAIL = { 'kim@butiful.info': 250 }

// user: { id, email } (either may be missing)
export function monthlyLimitFor(plan, user = {}) {
  const u = typeof user === 'string' ? { email: user } : (user || {})
  return INTERNAL_LIMITS_BY_USER_ID[u.id]
    ?? INTERNAL_LIMITS_BY_EMAIL[String(u.email || '').toLowerCase()]
    ?? PLAN_LIMITS[plan]
    ?? PLAN_LIMITS.free
}
