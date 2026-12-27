// Pure decision logic for Supabase auth-state events, extracted from the
// onAuthStateChange handler in App.jsx so the rules can be unit-tested without
// mounting the app or a DOM.
//
// THE BUG THIS FIXES (intermittent Google sign-in kick-back / Apple 2.1a bounce)
// --------------------------------------------------------------------------
// Supabase emits an INITIAL_SESSION event whenever the auth client initializes
// or a listener subscribes. On the OAuth callback path the session does not
// exist yet — it is created by exchangeCodeForSession() — and on a cold start
// it is still being restored from storage. In both cases INITIAL_SESSION fires
// with session === null.
//
// The old handler treated EVERY null-session event as a sign-out: it cleared
// the user and navigated to the splash/sign-in screen. Because that null
// INITIAL_SESSION and the real SIGNED_IN race for the same auth lock, whichever
// lands last wins. When the null event lands last, it destroyed the session the
// exchange had just created and bounced the user back to sign-in — intermittently.
//
// The fix: a null session is only a sign-out when the event is an actual
// sign-out event (SIGNED_OUT / USER_DELETED) AND no callback exchange is in
// flight. INITIAL_SESSION (and any other event) with a null session is transient
// and must be ignored — never used to clear a valid or imminent session.

// Events that genuinely mean "there is no longer a user".
export const AUTH_CLEARING_EVENTS = new Set(['SIGNED_OUT', 'USER_DELETED'])

// Public, no-auth pages that must never be redirected to the app or splash by
// an auth event (marketing/SEO surfaces). Mirrors the guards in App.jsx.
export function isPublicPath(pathname = '') {
  return (
    pathname.startsWith('/recipe/') ||
    pathname.startsWith('/recipes/') ||
    pathname === '/blog' ||
    pathname.startsWith('/blog/') ||
    pathname === '/about' ||
    pathname === '/contact' ||
    pathname === '/references' ||
    pathname === '/cookbooks' ||
    pathname.startsWith('/cookbooks/')
  )
}

// Screens on which the user is actively signing in. A session that arrives
// while one of these is showing must always move the user into the app.
export const AUTH_SCREENS = new Set(['login', 'signup'])

// What to do with the screen once a user has signed in (or a session arrived
// from another tab). Pure, so the rule is unit-tested.
//
//   'stay'               — a signed-in visitor is reading a public page (a
//                          standalone /recipes/:slug or /blog page, or the
//                          homepage with a recipe quick view open, whose URL is
//                          /recipes/:slug). Never pull them into the app.
//   'enter-app'          — normal case: go to disclaimer/onboarding/home.
//   'enter-app-reset-url'— the user signed in from the Sign In / Create Account
//                          screen while the URL was still a public path (they
//                          got there from a public page or from the homepage
//                          recipe quick view, neither of which changes the URL
//                          back). They explicitly signed in, so enter the app
//                          and put the URL back to '/'.
//
// THE BUG THIS FIXES (App Review 2.1(a), build 8, 2026-11-05): the public-path
// guard was applied to every sign-in, so after homepage recipe card → "Get
// Started Free" → Sign In, a successful sign-in left the user on the Sign In
// screen with no message — "we remained on the login screen after tapping
// Sign in".
export function postSignInNavigation({ pathname = '', onAuthScreen = false } = {}) {
  if (!isPublicPath(pathname)) return 'enter-app'
  return onAuthScreen ? 'enter-app-reset-url' : 'stay'
}

// Given a Supabase auth event, the session it carried, and the app's current
// auth context, return the single action the app should take. Pure: no side
// effects, no DOM, no Supabase calls.
//
//   ctx.inCallback      — an OAuth/verify code exchange is in flight; that flow
//                         owns navigation, so the listener must not navigate and
//                         must not sign the user out from under it.
//   ctx.appInitialized  — the app has already routed a signed-in user into the
//                         app once this session (so a repeat SIGNED_IN must not
//                         re-navigate, e.g. a token refresh on window refocus).
//   ctx.onAuthScreen    — the Sign In or Create Account screen is on display
//                         (see AUTH_SCREENS), i.e. the user is signing in now.
//
// Action types:
//   'recovery'          — password-recovery link: go to reset-password.
//   'adopt-callback'    — a user arrived while a callback exchange is in flight:
//                         adopt the session but let the callback flow navigate.
//   'sign-in-navigate'  — first sign-in of the session: load data and go to app.
//   'refresh-user'      — a user-bearing event that must only refresh in-memory
//                         user state, never navigate (INITIAL_SESSION with a
//                         restored user, TOKEN_REFRESHED, USER_UPDATED, or a
//                         repeat SIGNED_IN once already initialized).
//   'sign-out'          — a genuine sign-out: clear state and go to splash.
//   'ignore'            — transient/irrelevant: do nothing. THIS is what a null
//                         INITIAL_SESSION now maps to instead of a sign-out.
export function decideAuthAction(event, session, ctx = {}) {
  const { inCallback = false, appInitialized = false, onAuthScreen = false } = ctx
  const hasUser = !!session?.user

  if (event === 'PASSWORD_RECOVERY') {
    return { type: 'recovery' }
  }

  if (hasUser) {
    if (event === 'SIGNED_IN' && inCallback) return { type: 'adopt-callback' }
    // A SIGNED_IN that arrives while the Sign In / Create Account screen is
    // showing is the user signing in right now: it must always take them into
    // the app, even if an earlier sign-in already marked the app initialized.
    // (App Review 2.1(a), 2026-11-05: a first sign-in that did not navigate set
    // appInitialized, so every later tap on Sign In was a silent 'refresh-user'.)
    if (event === 'SIGNED_IN' && (!appInitialized || onAuthScreen)) return { type: 'sign-in-navigate' }
    // Any other user-bearing event (INITIAL_SESSION with a restored user,
    // TOKEN_REFRESHED, USER_UPDATED, or a repeat SIGNED_IN when already in the
    // app) refreshes the in-memory user only. Never re-navigates.
    return { type: 'refresh-user' }
  }

  // No user in THIS event. Only a real sign-out clears state and navigates.
  // A callback exchange in flight owns the outcome, so never sign out under it.
  if (AUTH_CLEARING_EVENTS.has(event) && !inCallback) {
    return { type: 'sign-out' }
  }

  // Transient null session (INITIAL_SESSION before the exchange completes or
  // before cold-start restore finishes, or any stray null event): do nothing.
  return { type: 'ignore' }
}

// Maps the common English error strings Supabase Auth returns to translation
// keys. English users keep seeing the server text unchanged; for any other
// language known messages are translated and unknown ones pass through as-is.
const AUTH_ERROR_PATTERNS = [
  [/invalid login credentials/i, 'auth.error.invalidCredentials'],
  [/email not confirmed/i, 'auth.error.emailNotConfirmed'],
  [/user already registered/i, 'auth.error.userAlreadyRegistered'],
  [/email rate limit exceeded/i, 'auth.error.rateLimit'],
  [/for security purposes, you can only request this/i, 'auth.error.tooManyRequests'],
  [/unable to validate email address/i, 'auth.error.invalidEmail'],
  [/password should be at least/i, 'auth.error.passwordShortServer'],
  [/new password should be different/i, 'auth.error.samePassword'],
  [/password is too weak|weak password/i, 'auth.error.weakPassword'],
  [/failed to fetch|network request failed|networkerror|load failed/i, 'auth.error.network'],
]

export function localizeAuthError(message, lang, t) {
  if (lang === 'en' || !message) return message
  const hit = AUTH_ERROR_PATTERNS.find(([re]) => re.test(message))
  return hit ? t(hit[1]) : message
}
