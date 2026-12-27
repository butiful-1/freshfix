import { useState, useEffect, useRef } from 'react'
import { apiUrl } from './apiBase'
import { supabase } from './supabase'
import { MARKETING_CONSENT_VERSION } from './marketingConsent'
import { App as CapacitorApp } from '@capacitor/app'
import { isNativeApp, NATIVE_AUTH_SCHEME, closeNativeBrowser } from './authRedirect'
import { signOutToastMessage, ACCOUNT_DELETED_MESSAGE } from './signOutToast'
import { signOutFast } from './signOut'
import { decideAuthAction, isPublicPath, postSignInNavigation, AUTH_SCREENS } from './authState'
import { checkSavedSession, createSerialQueue, hasStoredSession, PROFILE_WAIT_MS } from './sessionCheck'
import { isIOSNative } from './platform'
import * as iap from './iap/store'
import * as googleIap from './iap/googleStore'

// Races a promise against a ms timeout; on timeout resolves with `fallback`
// instead of rejecting so callers can proceed gracefully without re-throwing.
const withTimeout = (promise, ms, fallback) =>
  Promise.race([promise, new Promise(r => setTimeout(() => r(fallback), ms))])
import SplashScreen from './components/SplashScreen'
import SessionCheckScreen from './components/SessionCheckScreen'
import SignUpScreen from './components/SignUpScreen'
import LoginScreen from './components/LoginScreen'
import DisclaimerPopup from './components/DisclaimerPopup'
import OnboardingScreen from './components/OnboardingScreen'
import { fetchRecipeImage } from './recipeImage.js'
import { apiFetch } from './apiAuth.js'
import { createShareLink, stopSharingRecipe, stopSharing, listShares, existingShareUrl, shareSourceKey } from './shareClient.js'
import { requestTransform, TRANSFORM_TIMEOUT_MS, TRY_AGAIN_AFTER_MS } from './transformRequest.js'
import { useI18n } from './i18n/index.jsx'
import HomeScreen from './components/HomeScreen'
import ResultsScreen from './components/ResultsScreen'
import ShoppingListScreen from './components/ShoppingListScreen'
import SavedRecipesScreen from './components/SavedRecipesScreen'
import AboutScreen from './components/AboutScreen'
import PricingScreen from './components/PricingScreen'
import UpgradeModal from './components/UpgradeModal'
import PaymentSuccessScreen from './components/PaymentSuccessScreen'
import PaymentCancelScreen from './components/PaymentCancelScreen'
import RecipeShareScreen from './components/RecipeShareScreen'
import BottomNav from './components/BottomNav'
import WhatSoundsGoodScreen from './components/WhatSoundsGoodScreen'
import ResetPasswordScreen from './components/ResetPasswordScreen'
import PublicRecipesIndex from './components/PublicRecipesIndex'
import PublicRecipePage from './components/PublicRecipePage'
import BlogIndex from './components/BlogIndex'
import BlogPostPage from './components/BlogPostPage'
import AboutPage from './components/AboutPage'
import ContactPage from './components/ContactPage'
import MarketingConsentBanner from './components/MarketingConsentBanner'
import ReferencesScreen from './components/ReferencesScreen'
import ReferencesPage from './components/ReferencesPage'
import { CookbooksIndex, CookbookPage, CookbookThankYou, CookbookDownload, CookbookFind } from './components/CookbookPages'
import { cookbookRoute } from './cookbookClient'

// Allowances are shared with the server; the owner's raised allowance is keyed
// by user id so it survives an email change (src/planLimits.js).
import { monthlyLimitFor } from './planLimits.js'
import { DEFAULT_SERVINGS, normalizeServings, scaleRecipe, rebaseRecipe, currentServingsOf } from './servings.js'

const SERVINGS_KEY = 'old2new_servings'
const readServingsChoice = () => {
  try { return normalizeServings(Number(localStorage.getItem(SERVINGS_KEY))) ?? DEFAULT_SERVINGS } catch { return DEFAULT_SERVINGS }
}

export default function App() {
  // ── Auth ──────────────────────────────────────
  const [user, setUser]           = useState(null)
  const [profile, setProfile]     = useState(null)
  // authChecked = the startup session check has an answer (or is not needed).
  // While it is false the app shows the "opening your account" message — never
  // the public sign-in page, which is only shown once the check confirms there
  // is no session (see src/sessionCheck.js).
  const [authChecked, setAuthChecked] = useState(() => {
    const p = window.location.pathname
    if (p === '/auth/callback' || p.startsWith('/recipe/') || (p === '/' && !!new URLSearchParams(window.location.search).get('code'))) return true
    // Public marketing/SEO pages never wait on the session.
    if (isPublicPath(p)) return true
    // Nothing saved on this device = definitely signed out: show the public
    // page on the very first frame, with no loading step.
    return !hasStoredSession()
  })
  // The check could not complete (offline / timed out): show a retry.
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false)

  // ── Navigation ────────────────────────────────
  const [screen, setScreen] = useState(() => {
    const p = window.location.pathname
    if (p === '/auth/callback') return 'callback'
    if (p === '/' && new URLSearchParams(window.location.search).get('code')) return 'callback'
    if (p.startsWith('/recipe/')) return 'recipe-share'
    if (p === '/recipes') return 'recipes-index'
    if (p.startsWith('/recipes/')) return 'recipe-public'
    if (p === '/blog') return 'blog-index'
    if (p.startsWith('/blog/')) return 'blog-post'
    if (p === '/about') return 'about-page'
    if (p === '/contact') return 'contact-page'
    if (p === '/references') return 'references-page'
    // The cookbook store (one-time Stripe purchases) is website-only: never in the
    // installed apps (App Store / Play digital-goods rules).
    const cookbook = !isNativeApp() && cookbookRoute(p)
    if (cookbook) return cookbook.screen
    if (p === '/success') return 'success'
    if (p === '/cancel') return 'cancel'
    return 'splash'
  })
  // Public /recipes/:slug — set synchronously from the initial URL so the
  // first render (before the URL-routing effect runs) already has it.
  const [publicRecipeSlug] = useState(() => {
    const p = window.location.pathname
    return p.startsWith('/recipes/') ? p.split('/recipes/')[1]?.split('?')[0] : null
  })
  // Public /blog/:slug — same synchronous-from-URL pattern as publicRecipeSlug.
  const [publicBlogSlug] = useState(() => {
    const p = window.location.pathname
    return p.startsWith('/blog/') ? p.split('/blog/')[1]?.split('?')[0] : null
  })
  // Public /cookbooks/:slug (website cookbook store).
  const [cookbookSlug] = useState(() => cookbookRoute(window.location.pathname)?.slug || null)
  const [showDisclaimer, setShowDisclaimer] = useState(false)
  const [callbackStatus, setCallbackStatus] = useState('loading') // 'loading' | 'success' | 'error'
  const [callbackError,  setCallbackError]  = useState('')
  const [callbackType, setCallbackType] = useState(() => {
    const p = window.location.pathname
    const s = new URLSearchParams(window.location.search)
    if (p === '/auth/callback') {
      if (s.get('type') === 'recovery') return 'recovery'
      if (s.get('code') || window.location.hash.includes('access_token')) return 'oauth'
    }
    if (p === '/' && s.get('code')) return 'oauth'
    return null
  })                                                              // null | 'recovery' | 'oauth'
  const inCallbackRef = useRef(false)
  const appInitializedRef = useRef(false)
  // True while the startup session check is running: it owns the first routing
  // decision, so the auth listener must not navigate underneath it.
  const startupCheckRef = useRef(false)
  // Mirrors `screen` for the auth listeners below, which are registered once
  // and would otherwise only ever see the first render's value.
  const screenRef = useRef(screen)
  screenRef.current = screen
  const abortControllerRef = useRef(null)
  const servingsPersistRef = useRef(null) // debounces saving a servings change
  const tryAgainTimerRef = useRef(null)
  const transformGenerationRef = useRef(0)
  const isTimeoutRef = useRef(false)

  // ── Recipe state ──────────────────────────────
  const [recipeInput, setRecipeInput]     = useState('')
  const [selectedDiets, setSelectedDiets] = useState([])
  const [healthGoal, setHealthGoal] = useState('')
  // One app-wide language (English / Español), shared with the recipe request.
  const { lang: recipeLanguage, setLang: setRecipeLanguage, t } = useI18n()
  const lang = recipeLanguage
  // Image status for the CURRENT recipe: { id, status: 'loading' | 'failed' }.
  // Kept apart from the recipe so an image failure never touches recipe text.
  const [imageState, setImageState] = useState({ id: null, status: 'idle' })
  const [transformResult, setTransformResult] = useState(null)
  const [savedRecipes, setSavedRecipes]   = useState([])
  const [isLoading, setIsLoading]         = useState(false)
  const [showTryAgain, setShowTryAgain]   = useState(false)
  const [error, setError]                 = useState('')

  // ── Subscription ──────────────────────────────
  const [plan, setPlan]                     = useState('free')
  const [swapUsage, setSwapUsage]           = useState({ month: '', count: 0 })
  // Monthly allowance as last reported by the server (it enforces the limit);
  // null until a transform answers. Shown in preference to the local table.
  const [serverLimit, setServerLimit]       = useState(null)
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  // Servings chosen on the recipe screen (remembered on this device).
  const [servingsChoice, setServingsChoice] = useState(readServingsChoice)
  const [stripeSessionId, setStripeSessionId]   = useState(null)
  // Apple In-App Purchase (iOS only). The plan itself always comes from the
  // server-written profiles.plan; these hold StoreKit product info and the
  // entitlement source for the UI.
  const appleIAP = isIOSNative()
  // Google Play Billing (Android app only). The Android app is a Trusted Web
  // Activity of this site; the billing-enabled build (versionCode ≥ 9) exposes
  // the Digital Goods API, detected asynchronously below. Older Android builds
  // and plain browsers keep the old behaviour: no purchases shown.
  const [googleIAP, setGoogleIAP] = useState(false)
  // 'apple' | 'google' | null — which in-app store (if any) sells plans here.
  const storeIAP = appleIAP ? 'apple' : googleIAP ? 'google' : null
  const store = storeIAP === 'google' ? googleIap : iap
  const [appleProducts, setAppleProducts] = useState(null)
  const [appleProductsError, setAppleProductsError] = useState('')
  const [planSource, setPlanSource] = useState(null)
  const [iapBusy, setIapBusy] = useState(false)
  const [iapMessage, setIapMessage] = useState('')
  const [referencesReturnScreen, setReferencesReturnScreen] = useState('home')
  // Read the link id from the URL on the very first render. The share screen is
  // also chosen on the first render (see `screen` above); if the id arrived a
  // moment later, the page used to decide "Recipe not found" and never recover.
  const [sharedRecipeId, setSharedRecipeId]     = useState(() => {
    const m = window.location.pathname.match(/^\/recipe\/([0-9a-f-]{36})\/?$/i)
    return m ? m[1].toLowerCase() : null
  })
  // The signed-in customer's active public links ([{ id, sourceKey, url, name, imageUrl }]).
  const [shares, setShares] = useState([])

  // A different account has a different allowance.
  useEffect(() => { setServerLimit(null) }, [user?.id])

  useEffect(() => {
    if (!user?.id) { setShares([]); return }
    let alive = true
    listShares().then(list => { if (alive) setShares(list) })
    return () => { alive = false }
  }, [user?.id])

  // ── TWA (Android app) detection ───────────────
  // Persisted to sessionStorage so in-app navigation doesn't lose it.
  // The native iOS app is treated the same way: App Store rule 3.1.1 forbids
  // Stripe purchase flows in-app, so pricing/upgrade UI is hidden there too.
  const [isTWA] = useState(() => {
    if (isNativeApp()) return true
    if (new URLSearchParams(window.location.search).get('src') === 'twa') {
      sessionStorage.setItem('twa', '1')
      return true
    }
    return sessionStorage.getItem('twa') === '1'
  })

  // ── Dietary preferences ───────────────────────
  const [dietaryPreferences, setDietaryPreferences] = useState({})

  // ── Marketing email consent ───────────────────
  const [marketingEmailConsent, setMarketingEmailConsent] = useState(false)

  // ── Marketing consent banner (soft, dismissible nudge) ────────────
  const [bannerDismissedThisSession, setBannerDismissedThisSession] = useState(false)
  const [bannerDismissalCount] = useState(() => parseInt(localStorage.getItem('old2new_banner_dismissals') || '0', 10))
  // Hoisted above every early return further down (renderScreen's early
  // 'splash'/'recipes-index'/'blog-index'/'blog-post' returns) so the
  // useEffect below it is always called in the same order — Rules of Hooks.
  const showNav = !['splash', 'signup', 'login', 'onboarding', 'callback', 'success', 'cancel', 'recipe-share', 'reset-password', 'references-page'].includes(screen)
  const showMarketingBanner = showNav && !!user && !!profile
    && profile.marketing_email_consent_source == null
    && !bannerDismissedThisSession
    && bannerDismissalCount < 3
    && !showDisclaimer && !showUpgradeModal

  // One increment per browser-tab session, the first time the banner
  // becomes eligible to show — covers both an explicit X-close and
  // silently leaving/closing the tab without deciding (there's no reliable
  // way to distinguish those after the fact). Never touches Supabase.
  useEffect(() => {
    if (!showMarketingBanner) return
    if (sessionStorage.getItem('old2new_banner_counted_this_session')) return
    sessionStorage.setItem('old2new_banner_counted_this_session', '1')
    localStorage.setItem('old2new_banner_dismissals', String(bannerDismissalCount + 1))
  }, [showMarketingBanner, bannerDismissalCount])

  // ── Post-logout confirmation toast ────────────
  // Purely additive UI feedback — does not affect the sign-out call, the
  // auth-state redirect, or its timing (handled by onAuthStateChange below).
  const [justSignedOut, setJustSignedOut] = useState(false)
  // Separate from justSignedOut so a completed account deletion shows an
  // explicit "Account deleted" confirmation (App Store 5.1.1(v)) rather than
  // the generic sign-out toast — the sign-out call itself is the same.
  const [justDeletedAccount, setJustDeletedAccount] = useState(false)

  // ── 15-second "Try Again" timer ───────────────
  useEffect(() => {
    if (isLoading) {
      tryAgainTimerRef.current = setTimeout(() => setShowTryAgain(true), TRY_AGAIN_AFTER_MS)
    } else {
      clearTimeout(tryAgainTimerRef.current)
      setShowTryAgain(false)
    }
    return () => clearTimeout(tryAgainTimerRef.current)
  }, [isLoading])

  // ── isLoading safety net ──────────────────────
  // If the transform overlay somehow gets stuck (e.g. Supabase update hangs
  // after setScreen on a poor Android connection), force-reset after 45s.
  useEffect(() => {
    if (!isLoading) return
    const safety = setTimeout(() => {
      setIsLoading(false)
      setError(t('common.somethingWrong'))
    }, TRANSFORM_TIMEOUT_MS + 15000)
    return () => clearTimeout(safety)
  }, [isLoading])

  // ── Post-logout toast auto-dismiss ────────────
  useEffect(() => {
    if (!justSignedOut) return
    const t = setTimeout(() => setJustSignedOut(false), 5000)
    return () => clearTimeout(t)
  }, [justSignedOut])
  useEffect(() => {
    if (!justDeletedAccount) return
    const t = setTimeout(() => setJustDeletedAccount(false), 5000)
    return () => clearTimeout(t)
  }, [justDeletedAccount])

  // ── Load Supabase profile ─────────────────────
  // authUser (the Supabase auth user object, carrying user_metadata) is
  // optional and only used for the one-time marketing-consent sync below —
  // every existing call site already has it in scope.
  //
  // Several startup paths ask for the same profile at the same moment (the
  // session check and the auth listener's SIGNED_IN / INITIAL_SESSION events).
  // While a load for a user is in flight, later callers share it instead of
  // sending the same query again.
  const profileLoadRef = useRef({ userId: null, promise: null })
  const loadProfile = (userId, authUser = null) => {
    const inFlight = profileLoadRef.current
    if (inFlight.promise && inFlight.userId === userId) return inFlight.promise
    const promise = fetchProfile(userId, authUser).finally(() => {
      if (profileLoadRef.current.promise === promise) profileLoadRef.current = { userId: null, promise: null }
    })
    profileLoadRef.current = { userId, promise }
    return promise
  }
  const fetchProfile = async (userId, authUser = null, retries = 2) => {
    try {
      const { data } = await withTimeout(
        supabase.from('profiles').select('*').eq('id', userId).single(),
        5000, { data: null }
      )

      if (!data && retries > 0) {
        await new Promise(r => setTimeout(r, 600))
        return fetchProfile(userId, authUser, retries - 1)
      }
      if (!data) return

      const currentMonth = new Date().toISOString().slice(0, 7)
      let p = data

      if (data.swaps_month !== currentMonth) {
        const { data: updated } = await withTimeout(
          supabase.from('profiles')
            .update({ swaps_used: 0, swaps_month: currentMonth })
            .eq('id', userId).select().single(),
          5000, { data: null }
        )
        p = updated || { ...data, swaps_used: 0, swaps_month: currentMonth }
      }

      // One-time sync of signup-time marketing-consent metadata (set via
      // supabase.auth.signUp's options.data in SignUpScreen.jsx) into the
      // profile row. Gated on marketing_email_consent_source still being
      // null so this can never clobber a later Account Settings change.
      const signupConsent = authUser?.user_metadata?.marketing_email_consent
      if (p.marketing_email_consent_source == null && signupConsent !== undefined) {
        try {
          const { data: synced } = await supabase.from('profiles').update({
            marketing_email_consent: !!signupConsent,
            marketing_email_consent_source: authUser.user_metadata.marketing_email_consent_source || 'signup',
            marketing_email_consent_version: authUser.user_metadata.marketing_email_consent_version || null,
            marketing_email_consented_at: authUser.user_metadata.marketing_email_consented_at || null,
          }).eq('id', userId).select().single()
          if (synced) p = synced
        } catch (e) {
          console.error('loadProfile: marketing consent sync failed:', e.message)
        }
      }

      setProfile(p)
      setPlan(p.plan || 'free')
      // Legacy paid rows (before migration 006) were only ever written by the
      // Stripe webhook, so a paid plan with no recorded source is a web purchase.
      setPlanSource(p.entitlement_source || (['wellness', 'family'].includes(p.plan) ? 'stripe' : null))
      setSwapUsage({ month: p.swaps_month, count: p.swaps_used || 0 })
      setDietaryPreferences(p.dietary_preferences || {})
      setMarketingEmailConsent(!!p.marketing_email_consent)
    } catch (e) {
      console.error('loadProfile:', e.message)
    }
  }

  // ── Load saved recipes from Supabase ─────────
  const loadSavedRecipes = async (userId) => {
    try {
      const { data, error } = await withTimeout(
        supabase.from('saved_recipes')
          .select('id, recipe_data, is_shared')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
        5000, { data: null, error: null }
      )
      if (error) throw error
      if (data) setSavedRecipes(data.map(row => ({ ...row.recipe_data, id: row.id, is_shared: !!row.is_shared })))
    } catch (e) {
      console.error('loadSavedRecipes:', e.message)
    }
  }

  // ── Navigate after sign-in ────────────────────
  const goToApp = () => {
    const agreed    = localStorage.getItem('old2new_agreed')
    const onboarded = localStorage.getItem('old2new_onboarded')
    if (!agreed) {
      setShowDisclaimer(true)
      setScreen('onboarding')
    } else {
      setScreen(onboarded ? 'home' : 'onboarding')
    }
  }

  // ── Startup session check ─────────────────────
  // Restores the saved session (refreshing it over the network if it expired)
  // and routes on the confirmed answer. Also used by the Retry button.
  const runSessionCheck = async () => {
    const path = window.location.pathname

    // Callback, recipe-share, and root-with-OAuth-code paths set authChecked=true via
    // useState initializer; getSession() must not run — the URL routing effect owns those.
    // skipAutoInitialize:true on the Supabase client prevents _recoverAndRefresh() from
    // running automatically and blocking exchangeCodeForSession on callback paths.
    if (path === '/auth/callback' || path.startsWith('/recipe/') || (path === '/' && new URLSearchParams(window.location.search).get('code'))) return

    const startedAt = performance.now()
    setSessionCheckFailed(false)
    startupCheckRef.current = true
    try {
      // Manually initializes the auth client (non-callback paths only) so the
      // returning user's session is loaded from localStorage, then reads it.
      // Bounded: a refresh that cannot reach the server ends as 'error'.
      const result = await checkSavedSession(supabase.auth)
      console.log(`[Old2New] Session check: ${result.status}${result.reason ? ` (${result.reason})` : ''} in ${Math.round(performance.now() - startedAt)}ms`)
      if (result.status === 'error') {
        // Not confirmed either way: keep the sign-in page hidden, offer a retry.
        setSessionCheckFailed(true)
        return
      }
      const session = result.status === 'signed-in' ? result.session : null
      if (session?.user) {
        setUser(session.user)
        // Wait briefly for the profile (plan, usage) so the account opens with
        // the right plan; if it is slow, open anyway — it applies when it lands.
        await withTimeout(loadProfile(session.user.id, session.user), PROFILE_WAIT_MS)
        loadSavedRecipes(session.user.id)
        if (path !== '/success' && path !== '/cancel') {
          if (localStorage.getItem('old2new_pending_reset')) {
            localStorage.removeItem('old2new_pending_reset')
            setScreen('reset-password')
          } else if (!isPublicPath(path)) {
            // Public recipe pages (standalone /recipes/:slug, or the homepage
            // while a recipe quick-view modal has the URL set to /recipes/:slug
            // — see SplashScreen.jsx) and public blog pages (index /blog and
            // articles /blog/:slug) must never auto-redirect a signed-in
            // visitor into the app, same as /recipe/ share links below.
            goToApp()
          }
          appInitializedRef.current = true
        }
      }
      // Confirmed signed in (account opens) or confirmed signed out (public page).
      setAuthChecked(true)
      console.log(`[Old2New] Startup routed in ${Math.round(performance.now() - startedAt)}ms`)
    } catch (e) {
      console.error('[Old2New] Auth init error:', e.message)
      setSessionCheckFailed(true)
    } finally {
      startupCheckRef.current = false
    }
  }

  // ── Navigate after a sign-in event ────────────
  // `onAuthScreen` = the Sign In / Create Account screen was showing when the
  // session arrived. In that case the user always enters the app, even when the
  // URL is still a public path left over from a public page or the homepage
  // recipe quick view. See postSignInNavigation() in src/authState.js.
  const enterAppAfterSignIn = (onAuthScreen) => {
    const nav = postSignInNavigation({ pathname: window.location.pathname, onAuthScreen })
    if (nav === 'stay') return
    if (nav === 'enter-app-reset-url') window.history.replaceState({}, '', '/')
    goToApp()
  }

  // ── Auth initialization ───────────────────────
  useEffect(() => {
    runSessionCheck()

    // Cross-tab auth sync — fires when the callback tab writes supabase-auth-complete.
    // No appInitializedRef guard: this listener must always respond to cross-tab auth
    // events regardless of the current tab's initialization state.
    const handleCrossTabAuth = async (e) => {
      if (e.key !== 'supabase-auth-complete') return
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session?.user) {
          const onAuthScreen = AUTH_SCREENS.has(screenRef.current)
          setUser(session.user)
          await loadProfile(session.user.id, session.user)
          loadSavedRecipes(session.user.id)
          appInitializedRef.current = true
          enterAppAfterSignIn(onAuthScreen || AUTH_SCREENS.has(screenRef.current))
        }
      } catch (err) {
        console.error('[Old2New] Cross-tab auth sync error:', err.message)
      }
    }
    window.addEventListener('storage', handleCrossTabAuth)

    // Supabase calls the auth listener while it holds its auth lock and waits
    // for the listener to return. Every Supabase query (loadProfile) needs that
    // same lock, so awaiting one inside the listener stalls both until the
    // query's own timeouts give up (~16 s — the old slow start). The listener
    // therefore only records the event; the work runs from this queue, in
    // order, after the listener has returned and the lock is free.
    const enqueueAuthEvent = createSerialQueue(e => console.error('[Old2New] Auth state change error:', e.message))

    let subscription = null
    try {
      const { data } = supabase.auth.onAuthStateChange(
        (event, session) => {
          // Whether a callback exchange was in flight when the event was emitted.
          const inCallback = inCallbackRef.current
          enqueueAuthEvent(async () => {
            // decideAuthAction() encodes the fix for the intermittent OAuth
            // kick-back: a null session on INITIAL_SESSION (exchange still in
            // flight, or cold-start restore not finished) is 'ignore', NOT a
            // sign-out. Only a real SIGNED_OUT clears state and navigates. See
            // src/authState.js.
            const onAuthScreen = AUTH_SCREENS.has(screenRef.current)
            const action = decideAuthAction(event, session, {
              inCallback,
              appInitialized: appInitializedRef.current,
              onAuthScreen,
            })
            switch (action.type) {
              case 'recovery':
                setUser(session.user)
                await loadProfile(session.user.id, session.user)
                inCallbackRef.current = false
                appInitializedRef.current = true
                setScreen('reset-password')
                setSessionCheckFailed(false); setAuthChecked(true)
                break
              case 'adopt-callback':
                // A callback code exchange is in flight; that flow owns
                // navigation. Adopt the session so the app has the user, but do
                // not navigate here.
                setUser(session.user)
                await loadProfile(session.user.id, session.user)
                appInitializedRef.current = true
                break
              case 'sign-in-navigate': {
                // Restoring a saved session at startup also emits SIGNED_IN. The
                // startup check is already routing that user (and knows about
                // the payment-return and password-reset cases) — leave it to it.
                const duringStartupCheck = startupCheckRef.current
                setUser(session.user)
                await loadProfile(session.user.id, session.user)
                if (duringStartupCheck) break
                loadSavedRecipes(session.user.id)
                // Signing in from the Sign In / Create Account screen always
                // enters the app; the public-path guard only protects a
                // signed-in visitor who is reading a public page.
                enterAppAfterSignIn(onAuthScreen || AUTH_SCREENS.has(screenRef.current))
                appInitializedRef.current = true
                // A sign-in that lands while the startup check is still waiting
                // (or showing Retry) settles it: the user is confirmed signed in.
                setSessionCheckFailed(false); setAuthChecked(true)
                break
              }
              case 'refresh-user':
                // User-bearing event that must not re-navigate (INITIAL_SESSION
                // with a restored user, TOKEN_REFRESHED, USER_UPDATED, or a
                // repeat SIGNED_IN once already in the app).
                setUser(session.user)
                await loadProfile(session.user.id, session.user)
                break
              case 'sign-out':
                setUser(null); setProfile(null)
                setPlan('free'); setSwapUsage({ month: '', count: 0 })
                setPlanSource(null)
                setDietaryPreferences({})
                setSavedRecipes([])
                appInitializedRef.current = false
                // A signed-out session must never bounce a visitor off a public
                // marketing/SEO page (see isPublicPath).
                if (!isPublicPath(window.location.pathname)) {
                  setScreen('splash')
                }
                // A real sign-out is a confirmed signed-out state.
                setSessionCheckFailed(false); setAuthChecked(true)
                break
              case 'ignore':
              default:
                // Transient null session (e.g. INITIAL_SESSION before the OAuth
                // exchange completes). Do nothing — do NOT clear or navigate.
                break
            }
          })
        }
      )
      subscription = data.subscription
    } catch (e) {
      console.error('[Old2New] Auth listener error:', e.message)
      setAuthChecked(true)
    }

    return () => {
      subscription?.unsubscribe()
      window.removeEventListener('storage', handleCrossTabAuth)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Native deep links (iOS) ──────────────────
  // Supabase redirects email-confirmation / reset / OAuth links to
  // old2new://auth/callback?... which iOS hands to the app. Re-enter the
  // web app at /auth/callback so the URL-routing effect below handles it
  // exactly as on the web (same capacitor://localhost origin, so the PKCE
  // code verifier in localStorage is still available).
  useEffect(() => {
    if (!isNativeApp()) return
    const prefix = `${NATIVE_AUTH_SCHEME}://auth/callback`
    const handleUrl = (url) => {
      if (!url || !url.startsWith(prefix)) return
      // getLaunchUrl() keeps returning the same URL after we reload the
      // WebView below, which would loop forever — handle each link once.
      try {
        if (sessionStorage.getItem('old2new_handled_deeplink') === url) return
        sessionStorage.setItem('old2new_handled_deeplink', url)
      } catch {}
      const rest = url.slice(prefix.length) // "?code=...&type=..." and/or "#..."
      console.log('[Old2New] Native auth deep link received')
      closeNativeBrowser()
      window.location.assign(`/auth/callback${rest}`)
    }
    const sub = CapacitorApp.addListener('appUrlOpen', ({ url }) => handleUrl(url))
    CapacitorApp.getLaunchUrl().then(r => handleUrl(r?.url)).catch(() => {})
    return () => { sub.then(h => h.remove()).catch(() => {}) }
  }, [])

  // ── Start every screen at the top ─────────────
  // The app shell is one scroll container (main.screen on native), so a
  // screen opened from the bottom of a long page would otherwise inherit the
  // previous scroll offset.
  useEffect(() => {
    try { window.scrollTo(0, 0); document.querySelector('main.screen')?.scrollTo(0, 0) } catch {}
  }, [screen])

  // ── Google Play Billing detection (Android TWA only) ──
  useEffect(() => {
    if (!isTWA || appleIAP) return
    let cancelled = false
    googleIap.detectGoogleBilling()
      .then(ok => { if (!cancelled) { setGoogleIAP(ok); if (ok) console.log('[google-iap] Google Play Billing available') } })
      .catch(() => {})
    return () => { cancelled = true }
  }, [isTWA, appleIAP])

  // ── In-app store (Apple / Google Play): products, launch/resume entitlement sync, live updates ──
  useEffect(() => {
    if (!storeIAP) return
    const storeName = storeIAP === 'apple' ? t('common.storeApple') : t('common.storeGoogle')
    store.loadProducts()
      .then(p => { setAppleProducts(p); if (!p.length) setAppleProductsError(t('common.subscriptionsUnavailable')) })
      .catch(e => { console.error('[iap] products:', e.message); setAppleProductsError(t('common.pricesLoadFailed', { store: storeName })) })
  }, [storeIAP]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!storeIAP || !user) return
    let cancelled = false
    const sync = () => store.syncEntitlements()
      .then(r => { if (!cancelled && r?.plan) { setPlan(r.plan); setPlanSource(r.source || null); loadProfile(user.id, user) } })
      .catch(e => console.warn('[iap] sync:', e.message))
    sync()
    const onVisible = () => { if (document.visibilityState === 'visible') sync() }
    document.addEventListener('visibilitychange', onVisible)
    // StoreKit delivers renewals/approvals live; Google Play changes arrive via
    // the resume sync above (and server-side notifications).
    const stop = storeIAP === 'apple'
      ? iap.onTransactionUpdated((r) => { if (!cancelled && r?.plan) { setPlan(r.plan); setPlanSource(r.source || null); loadProfile(user.id, user) } })
      : () => {}
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisible); stop() }
  }, [storeIAP, user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── URL routing ──────────────────────────────
  useEffect(() => {
    const path   = window.location.pathname
    const params = new URLSearchParams(window.location.search)

    if (path === '/auth/callback') {
      setScreen('callback')
      inCallbackRef.current = true
      console.log('[Old2New] OAuth Path Used: CALLBACK')

      // Capture the full URL BEFORE replaceState wipes it, then clear immediately
      const url        = new URL(window.location.href)
      const code       = url.searchParams.get('code')
      const token_hash = url.searchParams.get('token_hash')
      const hash       = window.location.hash
      const hashParams = hash ? new URLSearchParams(hash.replace(/^#/, '')) : null
      const type       = url.searchParams.get('type') || hashParams?.get('type') || 'signup'
      const errorParam = url.searchParams.get('error')
      if (type === 'recovery') setCallbackType('recovery')
      else if (code || (hash && hash.includes('access_token'))) setCallbackType('oauth')

      console.log('[Old2New] Auth callback received:', {
        hasCode: !!code,
        hasTokenHash: !!token_hash,
        type,
        hasHashToken: hash.includes('access_token'),
        errorParam,
      })

      window.history.replaceState({}, '', '/');

      (async () => {
        try {
          let session = null

          if (errorParam) {
            throw new Error(url.searchParams.get('error_description') || errorParam)
          } else if (code) {
            console.log('[Old2New] PKCE code flow')
            const { data, error } = await supabase.auth.exchangeCodeForSession(code)
            if (error) throw error
            session = data.session
          } else if (token_hash) {
            console.log('[Old2New] OTP token_hash flow, type:', type)
            const { data, error } = await supabase.auth.verifyOtp({ token_hash, type })
            if (error) throw error
            session = data.session
          } else if (hash && hash.includes('access_token')) {
            console.log('[Old2New] Implicit hash flow')
            const hp = new URLSearchParams(hash.replace(/^#/, ''))
            const at = hp.get('access_token')
            const rt = hp.get('refresh_token')
            if (at && rt) {
              const { data: sd, error: se } = await supabase.auth.setSession({ access_token: at, refresh_token: rt })
              if (se) throw se
              session = sd?.session
            } else {
              const { data } = await supabase.auth.getSession()
              session = data?.session
            }
          } else {
            throw new Error('No valid auth parameters found in the confirmation URL.')
          }

          if (type === 'recovery') {
            localStorage.setItem('old2new_pending_reset', '1')
            console.log('[Old2New] Recovery verified, session?.user:', !!session?.user)
            // If the branch above didn't establish a session via setSession,
            // try again with whatever tokens verifyOtp returned.
            if (!session?.user && session?.access_token && session?.refresh_token) {
              const { data: sd2 } = await supabase.auth.setSession({
                access_token: session.access_token,
                refresh_token: session.refresh_token,
              })
              session = sd2?.session ?? session
            }
            const { data: check } = await supabase.auth.getSession()
            console.log('[Old2New] Recovery getSession check, user:', check?.session?.user?.email ?? null)
            if (!check?.session) {
              throw new Error('Recovery session could not be established. Please request a new reset link.')
            }
            appInitializedRef.current = true
            inCallbackRef.current = false
            setScreen('reset-password')
          } else if (session?.user) {
            console.log('[Old2New] Session established — navigating to app')
            localStorage.setItem('supabase-auth-complete', Date.now().toString())
            setUser(session.user)
            loadProfile(session.user.id, session.user)
            loadSavedRecipes(session.user.id)
            appInitializedRef.current = true
            inCallbackRef.current = false
            if (code || (hash && hash.includes('access_token'))) {
              goToApp()
            } else {
              setCallbackStatus('success')
              setTimeout(() => goToApp(), 400)
            }
          } else {
            console.warn('[Old2New] Exchange succeeded but no session — redirecting to login')
            window.location.replace('/?login=verified')
          }
        } catch (err) {
          console.error('[Old2New] Auth callback error:', err.message)
          // Check whether a previous click already established a session
          try {
            const { data } = await supabase.auth.getSession()
            if (data?.session?.user) {
              console.log('[Old2New] Already signed in — navigating to app')
              localStorage.setItem('supabase-auth-complete', Date.now().toString())
              setUser(data.session.user)
              loadProfile(data.session.user.id, data.session.user)
              loadSavedRecipes(data.session.user.id)
              appInitializedRef.current = true
              inCallbackRef.current = false
              if (code || (hash && hash.includes('access_token'))) {
                goToApp()
              } else {
                setCallbackStatus('success')
                setTimeout(() => goToApp(), 400)
              }
              return
            }
          } catch {}
          const expired = err.message.toLowerCase().includes('expired') || err.message.toLowerCase().includes('invalid')
          setCallbackError(expired
            ? t('common.linkExpiredConfirm')
            : t('common.verificationFailedWith', { message: err.message }))
          setCallbackStatus('error')
        }
      })()
    } else if (path === '/' && params.get('login') === 'verified') {
      // Arrived here after email verification succeeded but session wasn't created
      localStorage.setItem('old2new_login_hint', t('common.emailVerifiedHint'))
      window.history.replaceState({}, '', '/')
      setScreen('login')
    } else if (path === '/' && params.get('login') === 'reset') {
      localStorage.setItem('old2new_login_hint', 'Password updated! Sign in with your new password.')
      window.history.replaceState({}, '', '/')
      setScreen('login')
    } else if (path === '/' && window.location.hash.includes('access_token') && window.location.hash.includes('type=recovery')) {
      // Supabase sent recovery tokens in hash at root (redirectTo not whitelisted → site URL fallback).
      // detectSessionInUrl:false means Supabase will NOT auto-process this — we must setSession ourselves.
      const hp = new URLSearchParams(window.location.hash.replace(/^#/, ''))
      const at = hp.get('access_token')
      const rt = hp.get('refresh_token')
      window.history.replaceState({}, '', '/')
      localStorage.setItem('old2new_pending_reset', '1')
      console.log('[Old2New] Recovery hash at root — access_token present:', !!at, 'refresh_token present:', !!rt)
      ;(async () => {
        try {
          if (!at || !rt) throw new Error('Missing access_token or refresh_token in recovery hash')
          const { data, error } = await supabase.auth.setSession({ access_token: at, refresh_token: rt })
          if (error) throw error
          console.log('[Old2New] Root hash recovery session, user:', data?.session?.user?.email ?? null)
          if (!data?.session) throw new Error('setSession returned no session')
          setScreen('reset-password')
        } catch (err) {
          console.error('[Old2New] Root hash recovery error:', err.message)
          localStorage.removeItem('old2new_pending_reset')
          setScreen('login')
        }
      })()
    } else if (path === '/' && params.get('token_hash') && params.get('type') === 'recovery') {
      // Recovery link at root with query-param token_hash (older Supabase format)
      const tok = params.get('token_hash')
      window.history.replaceState({}, '', '/')
      localStorage.setItem('old2new_pending_reset', '1')
      console.log('[Old2New] Recovery token_hash at root — verifying')
      ;(async () => {
        try {
          const { data, error } = await supabase.auth.verifyOtp({ token_hash: tok, type: 'recovery' })
          if (error) throw error
          console.log('[Old2New] Root token_hash recovery, user:', data?.session?.user?.email ?? null)
          if (!data?.session) throw new Error('verifyOtp returned no session')
          await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
          setScreen('reset-password')
        } catch (err) {
          console.error('[Old2New] Root token_hash recovery error:', err.message)
          localStorage.removeItem('old2new_pending_reset')
          setScreen('login')
        }
      })()
    } else if (path === '/' && params.get('code')) {
      // OAuth code arrived at root instead of /auth/callback.
      // Covers: TWA WebView not receiving the deep-link redirect on first attempt,
      // or Supabase falling back to Site URL because /auth/callback isn't in the
      // allowed redirect URL list. detectSessionInUrl:false means Supabase won't
      // auto-process this — handle it the same way as the /auth/callback code branch.
      const code = params.get('code')
      window.history.replaceState({}, '', '/')
      setScreen('callback')
      inCallbackRef.current = true
      setCallbackType('oauth')
      console.log('[Old2New] OAuth Path Used: ROOT FALLBACK')
      ;(async () => {
        try {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) throw error
          const session = data.session
          if (!session?.user) throw new Error('No session returned from code exchange.')
          console.log('[Old2New] Root OAuth code fallback — session established')
          localStorage.setItem('supabase-auth-complete', Date.now().toString())
          setUser(session.user)
          loadProfile(session.user.id, session.user)
          loadSavedRecipes(session.user.id)
          appInitializedRef.current = true
          inCallbackRef.current = false
          goToApp()
        } catch (err) {
          console.error('[Old2New] Root OAuth code fallback error:', err.message)
          try {
            const { data } = await supabase.auth.getSession()
            if (data?.session?.user) {
              console.log('[Old2New] Root OAuth code fallback — already signed in')
              localStorage.setItem('supabase-auth-complete', Date.now().toString())
              setUser(data.session.user)
              loadProfile(data.session.user.id, data.session.user)
              loadSavedRecipes(data.session.user.id)
              appInitializedRef.current = true
              inCallbackRef.current = false
              goToApp()
              return
            }
          } catch {}
          const expired = err.message.toLowerCase().includes('expired') || err.message.toLowerCase().includes('invalid')
          setCallbackError(expired
            ? t('common.linkExpiredSignIn')
            : t('common.signInFailedWith', { message: err.message }))
          setCallbackStatus('error')
        }
      })()
    } else if (path === '/success') {
      setStripeSessionId(params.get('session_id'))
      setScreen('success')
    } else if (path === '/cancel') {
      setScreen('cancel')
    } else if (path.startsWith('/recipe/')) {
      const recipeId = path.split('/recipe/')[1]?.split('?')[0]
      if (recipeId) {
        setSharedRecipeId(recipeId)
        setScreen('recipe-share')
      }
    } else if (path === '/recipes') {
      setScreen('recipes-index')
    } else if (path.startsWith('/recipes/')) {
      setScreen('recipe-public')
    } else if (path === '/blog') {
      setScreen('blog-index')
    } else if (path.startsWith('/blog/')) {
      setScreen('blog-post')
    } else if (path === '/about') {
      setScreen('about-page')
    } else if (path === '/contact') {
      setScreen('contact-page')
    } else if (path === '/references') {
      setScreen('references-page')
    } else if (!isNativeApp() && cookbookRoute(path)) {
      setScreen(cookbookRoute(path).screen)
    } else {
      console.log('[Old2New] OAuth Path Used: HOMEPAGE (NO CODE)')
    }
  }, [])

  // ── Handlers ─────────────────────────────────
  const handleAgreeDisclaimer = () => {
    localStorage.setItem('old2new_agreed', '1')
    setShowDisclaimer(false)
    setScreen(localStorage.getItem('old2new_onboarded') ? 'home' : 'onboarding')
  }

  const handleOnboardingComplete = (diets) => {
    localStorage.setItem('old2new_onboarded', '1')
    if (diets.length > 0) setSelectedDiets(diets)
    setScreen('home')
  }

  const handleDietToggle = (diet) =>
    setSelectedDiets(prev =>
      prev.includes(diet) ? prev.filter(d => d !== diet) : [...prev, diet]
    )

  const transformLimit = serverLimit ?? monthlyLimitFor(plan, user || {})

  const handleServingsChoice = (n) => {
    const v = normalizeServings(n)
    if (!v) return
    setServingsChoice(v)
    try { localStorage.setItem(SERVINGS_KEY, String(v)) } catch {}
  }

  const handleTransform = async () => {
    if (!recipeInput.trim()) { setError(t('common.enterDish')); return }
    if (selectedDiets.length === 0 && !healthGoal.trim()) { setError(t('common.selectDiet')); return }

    const limit = transformLimit
    if (limit !== undefined && swapUsage.count >= limit) {
      setShowUpgradeModal(true); return
    }

    // Increment generation first so any in-flight request's catch/finally sees a stale
    // generation and bails out — prevents the old finally from killing the new overlay.
    const generation = ++transformGenerationRef.current
    abortControllerRef.current?.abort()

    const controller = new AbortController()
    abortControllerRef.current = controller
    isTimeoutRef.current = false
    setIsLoading(true)
    setError('')

    // Generation can take over a minute (long Spanish recipes + safety checks). The
    // server limit is 120 s (api/transform.js); wait slightly less than that.
    const timeoutId = setTimeout(() => {
      isTimeoutRef.current = true
      controller.abort()
    }, TRANSFORM_TIMEOUT_MS)

    try {
      let data
      try {
        data = await requestTransform(apiUrl('/api/transform'),
          { recipe: recipeInput, diets: selectedDiets, dietaryPreferences, healthGoal, language: recipeLanguage, servings: servingsChoice },
          { signal: controller.signal })
      } catch (e) {
        if (e.name === 'AbortError') throw e
        // The server enforces the plan. These answers arrive before any recipe is
        // generated, so nothing was used.
        if (e.code === 'limit_reached') {
          if (e.usage) setSwapUsage(prev => ({ ...prev, count: e.usage.used }))
          if (Number.isInteger(e.usage?.limit)) setServerLimit(e.usage.limit)
          setShowUpgradeModal(true)
          return
        }
        if (e.code === 'rate_limited') throw new Error(t('common.rateLimited'))
        if (e.code === 'auth_required') throw new Error(t('common.sessionExpired'))
        if (e.code === 'too_long') throw new Error(t('common.recipeTooLong'))
        // Server messages are English; keep them for English, use translated text otherwise.
        throw new Error(lang === 'en' && e.fromServer ? e.message : (e.status === 503 ? t('common.kitchenBusy') : (lang === 'en' ? t('common.transformFailed') : t('common.somethingWrong'))))
      }
      // `usage` is the server's count for this month; `usageId` ties image retries to this recipe.
      const { usage: serverUsage, ...recipeData } = data
      const generated = { ...recipeData, language: data.language || recipeLanguage, originalRecipe: recipeInput, diets: selectedDiets, id: Date.now(), ...(serverUsage?.id ? { usageId: serverUsage.id } : {}) }
      // The server writes the recipe for the chosen servings. If it came back with
      // a different number (older server, or the model ignored it), rescale here so
      // the person always gets what they picked. The written recipe is kept as the
      // original for later adjustments.
      const result = currentServingsOf(generated) && currentServingsOf(generated) !== servingsChoice
        ? scaleRecipe(generated, servingsChoice)
        : generated
      if (Number.isInteger(serverUsage?.limit)) setServerLimit(serverUsage.limit)
      setTransformResult(result)
      setScreen('results')
      // Close the loading overlay NOW — before any Supabase writes.
      // Awaiting Supabase on a poor Android/TWA connection can hang indefinitely,
      // leaving isLoading=true on top of every screen the user navigates to.
      if (transformGenerationRef.current === generation) setIsLoading(false)

      // Fire image generation asynchronously — the recipe is already on screen.
      if (result.imagePrompt) requestRecipeImage(result.id, result.imagePrompt, result.usageId)

      if (serverUsage && typeof serverUsage.used === 'number') {
        // Counted by the server when the recipe was delivered — just show it.
        setSwapUsage({ month: serverUsage.month || swapUsage.month, count: serverUsage.used })
        setProfile(prev => prev ? { ...prev, swaps_used: serverUsage.used, ...(serverUsage.month ? { swaps_month: serverUsage.month } : {}) } : prev)
      } else {
        // Older server without server-side counting: keep the previous behaviour.
        const newCount = swapUsage.count + 1
        setSwapUsage(prev => ({ ...prev, count: newCount }))
        if (user) {
          supabase.from('profiles')
            .update({ swaps_used: newCount })
            .eq('id', user.id)
            .then(() => setProfile(prev => prev ? { ...prev, swaps_used: newCount } : prev))
            .catch(e => console.error('profile update:', e.message))
        }
      }
    } catch (err) {
      // Stale request — a retry is already in flight, ignore this outcome entirely.
      if (transformGenerationRef.current !== generation) return
      if (err.name === 'AbortError') {
        if (isTimeoutRef.current) {
          setError(t('common.transformTimeout'))
        }
        // User-initiated cancel: silent — they know what they did.
      } else {
        setError(err.message || t('common.somethingWrong'))
      }
    } finally {
      clearTimeout(timeoutId)
      // Only the current generation closes the overlay.
      if (transformGenerationRef.current === generation) setIsLoading(false)
    }
  }

  // Generates ONLY the image for a recipe already on screen. Never touches the
  // recipe text or its language; on error/timeout it ends the spinner and
  // leaves a "Retry image" action.
  const requestRecipeImage = (recipeId, imagePrompt, transformId = null) => {
    setImageState({ id: recipeId, status: 'loading' })
    fetchRecipeImage(apiUrl('/api/generate-image'), imagePrompt, { transformId })
      .then(img => {
        setImageState(cur => (cur.id === recipeId ? { id: recipeId, status: 'idle' } : cur))
        setTransformResult(prev => {
          if (!prev || prev.id !== recipeId) return prev
          const updated = { ...prev, imageUrl: img.imageUrl, imagePrompt: img.imagePrompt, imageModel: img.imageModel, imageGeneratedAt: img.imageGeneratedAt }
          // If the recipe was already saved (Supabase UUID), silently backfill the image
          if (typeof prev.id === 'string' && prev.id.includes('-')) {
            supabase.from('saved_recipes').update({ recipe_data: updated }).eq('id', prev.id).catch(() => {})
          }
          return updated
        })
      })
      .catch(err => {
        console.error('[Old2New] Image error:', err.message)
        setImageState(cur => (cur.id === recipeId ? { id: recipeId, status: 'failed' } : cur))
      })
  }

  const handleRetryImage = () => {
    if (!transformResult?.imagePrompt) return
    requestRecipeImage(transformResult.id, transformResult.imagePrompt, transformResult.usageId)
  }

  const handleCancelTransform = () => {
    // Mark as user-initiated so the catch stays silent, then abort.
    isTimeoutRef.current = false
    abortControllerRef.current?.abort()
  }

  const handleSaveRecipe = async (currentIngredients) => {
    if (!transformResult || !user) return
    try {
      const title = transformResult.transformedRecipe?.name || transformResult.originalName || 'Saved Recipe'
      const { id: _tempId, ...recipeToStore } = transformResult

      const ingredientsChanged = currentIngredients &&
        JSON.stringify(currentIngredients) !== JSON.stringify(transformResult.transformedRecipe?.ingredients)

      if (currentIngredients) {
        recipeToStore.transformedRecipe = { ...recipeToStore.transformedRecipe, ingredients: currentIngredients }
      }

      if (ingredientsChanged) {
        const syncRes = await apiFetch(apiUrl('/api/sync-recipe'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // The stored original amounts (servingScale) are not needed for a re-sync;
          // the edited list becomes the new original once it returns.
          body: JSON.stringify({ recipe: { ...recipeToStore, servingScale: undefined }, dietaryPreferences }),
        })
        const syncBody = await syncRes.json()
        if (!syncRes.ok) {
          if (syncBody.code === 'rate_limited') throw new Error(t('common.rateLimited'))
          if (syncBody.code === 'auth_required') throw new Error(t('common.sessionExpired'))
          throw new Error(lang === 'en' ? (syncBody.error || t('common.syncFailed')) : t('common.syncFailed'))
        }
        if (syncBody.transformedRecipe?.instructions) {
          recipeToStore.transformedRecipe = {
            ...recipeToStore.transformedRecipe,
            instructions: syncBody.transformedRecipe.instructions,
          }
        }
        if (syncBody.shoppingList) recipeToStore.shoppingList = syncBody.shoppingList
      }

      // Edited ingredients become the recipe's original for later serving changes.
      const toStore = ingredientsChanged ? rebaseRecipe(recipeToStore) : recipeToStore

      const { data, error } = await supabase
        .from('saved_recipes')
        .insert({ user_id: user.id, title, recipe_data: toStore })
        .select('id')
        .single()
      if (error) throw error
      const savedResult = {
        ...transformResult,
        transformedRecipe: toStore.transformedRecipe,
        shoppingList: toStore.shoppingList,
        ...(toStore.servingScale ? { servingScale: toStore.servingScale } : {}),
        id: data.id,
      }
      setTransformResult(savedResult)
      setSavedRecipes(prev => [savedResult, ...prev.filter(r => r.id !== transformResult.id)])
    } catch (e) {
      console.error('handleSaveRecipe:', e.message)
      throw e
    }
  }

  const handleDeleteSaved = async (id) => {
    setSavedRecipes(prev => prev.filter(r => r.id !== id))
    try {
      await supabase.from('saved_recipes').delete().eq('id', id)
    } catch (e) {
      console.error('handleDeleteSaved:', e.message)
    }
  }

  // Change servings on the recipe on screen: rescaled on the device from the
  // original amounts — no AI call, no recipe credit. A saved recipe keeps the
  // new servings; an active public link is refreshed with the new amounts.
  const handleChangeServings = (n) => {
    const current = transformResult
    if (!current) return
    const next = scaleRecipe(current, n)
    if (next === current) return
    setTransformResult(next)
    const savedId = typeof next.id === 'string' && next.id.includes('-') ? next.id : null
    if (savedId) setSavedRecipes(prev => prev.map(r => r.id === savedId ? { ...next, is_shared: r.is_shared } : r))
    clearTimeout(servingsPersistRef.current)
    servingsPersistRef.current = setTimeout(() => {
      if (savedId && user) {
        const { id: _id, is_shared: _shared, ...recipe_data } = next
        supabase.from('saved_recipes').update({ recipe_data }).eq('id', savedId)
          .then(({ error }) => { if (error) console.error('[Old2New] Could not save servings:', error.message) })
      }
      // Links from earlier app versions read the saved recipe itself (updated above).
      if (user && shares.some(s => s.sourceKey === shareSourceKey(next))) {
        createShareLink(next, {}).catch(e => console.error('[Old2New] Could not refresh shared recipe:', e.message))
      }
    }, 600)
  }

  const handleViewSaved  = (recipe) => { setTransformResult(recipe); setScreen('results') }
  const handleStartOver  = () => { setTransformResult(null); setError(''); setScreen('home') }

  const handleSelectIdea = (idea) => {
    setRecipeInput(`${idea.name}. ${idea.description}`)
    setScreen('home')
  }

  // The plan itself is only written server-side (Stripe webhook and
  // /api/verify-session with the service role); the database rejects client
  // plan changes. Here we just reflect the verified plan locally and reload.
  const handlePlanUpdate = async (newPlan) => {
    setPlan(newPlan)
    const resetUsage = { month: new Date().toISOString().slice(0, 7), count: 0 }
    setSwapUsage(resetUsage)
    setProfile(prev => prev ? { ...prev, plan: newPlan, swaps_used: 0 } : prev)
    if (user) loadProfile(user.id, user)
  }

  // Sharing a recipe makes it readable at its public /recipe/<id> link.
  const handleMarkShared = async (id) => {
    if (!user || typeof id !== 'string') return
    setSavedRecipes(prev => prev.map(r => r.id === id ? { ...r, is_shared: true } : r))
    const { error } = await supabase.from('saved_recipes').update({ is_shared: true }).eq('id', id)
    if (error) console.error('[Old2New] Could not mark recipe shared:', error.message)
  }

  // Share Recipe: create (or reuse) the recipe's public link and return its URL.
  // Works for new, unsaved recipes too; never saves the recipe, never counts as
  // a transformation. Only display fields are published (src/publicRecipe.js).
  const handleCreateShareLink = async (recipe) => {
    const existing = existingShareUrl(recipe, shares)
    if (existing) return existing
    const { url, share } = await createShareLink(recipe, { fallbackMarkShared: handleMarkShared })
    if (share) setShares(prev => [share, ...prev.filter(s => s.sourceKey !== share.sourceKey)])
    return url
  }

  // Stop sharing: the link stops working; the recipe (saved or not) is kept.
  const handleStopSharing = async (recipe) => {
    await stopSharingRecipe(recipe, shares)
    const key = shareSourceKey(recipe)
    setShares(prev => prev.filter(s => s.sourceKey !== key))
    if (typeof recipe?.id === 'string') {
      setSavedRecipes(prev => prev.map(r => r.id === recipe.id ? { ...r, is_shared: false } : r))
      setTransformResult(prev => prev && prev.id === recipe.id ? { ...prev, is_shared: false } : prev)
    }
  }

  const handleStopShareLink = async (shareId) => {
    await stopSharing({ id: shareId })
    setShares(prev => prev.filter(s => s.id !== shareId))
  }

  const handleSaveDietaryPreferences = async (prefs) => {
    if (!user) return
    setDietaryPreferences(prefs)
    setProfile(prev => prev ? { ...prev, dietary_preferences: prefs } : prev)
    try {
      await supabase.from('profiles').update({ dietary_preferences: prefs }).eq('id', user.id)
    } catch (e) {
      console.error('handleSaveDietaryPreferences:', e.message)
    }
  }

  // Turning consent off (with no explicit source, e.g. the Account Settings
  // toggle) only flips the boolean — consented_at/source/version are left as
  // the historical record of the last time it was turned on. Callers with a
  // known distinct origin (e.g. the marketing banner) can pass `source` to
  // record it explicitly, on either the accept or decline path.
  const handleSaveMarketingConsent = async (consent, source) => {
    if (!user) return
    setMarketingEmailConsent(consent)
    setProfile(prev => prev ? { ...prev, marketing_email_consent: consent } : prev)
    const updates = { marketing_email_consent: consent }
    if (consent) {
      updates.marketing_email_consented_at = new Date().toISOString()
      updates.marketing_email_consent_source = source || 'account_settings'
      updates.marketing_email_consent_version = MARKETING_CONSENT_VERSION
    } else if (source) {
      updates.marketing_email_consent_source = source
      updates.marketing_email_consent_version = MARKETING_CONSENT_VERSION
    }
    try {
      await supabase.from('profiles').update(updates).eq('id', user.id)
    } catch (e) {
      console.error('handleSaveMarketingConsent:', e.message)
    }
  }

  const handleBannerYes        = () => handleSaveMarketingConsent(true, 'banner_accept')
  // "Maybe later" is the soft, session-only snooze (reappears next visit,
  // up to 3 visits — see bannerDismissalCount). The X button is the
  // permanent decline, writing to Supabase — see MarketingConsentBanner.jsx.
  const handleBannerMaybeLater = () => setBannerDismissedThisSession(true)
  const handleBannerDecline    = () => handleSaveMarketingConsent(false, 'banner_decline')

  // ── Apple In-App Purchase (iOS) ───────────────
  // Every path ends in the server verifying Apple's signed transaction and
  // writing profiles.plan; the client only reloads the profile afterwards.
  const applyIapResult = async (result) => {
    if (result?.plan) { setPlan(result.plan); setPlanSource(result.source || null) }
    if (user) await loadProfile(user.id, user)
  }

  // Buy or switch plans through whichever store this app runs in.
  const handleApplePurchase = async (planKey) => {
    if (!user) throw new Error(t('common.signInToSubscribe'))
    try {
      const result = storeIAP === 'google'
        ? await googleIap.purchasePlan(planKey)
        : await iap.purchasePlan(planKey, user.id)
      await applyIapResult(result)
      if (result?.deferred && result.deferredPlan) {
        return { plan: result?.plan, deferred: true, message: `Your plan changes to ${result.deferredPlan === 'family' ? 'Premium' : 'Plus'} at your next renewal. Until then you keep ${result?.plan === 'family' ? 'Premium' : 'Plus'}.` }
      }
      return { plan: result?.plan }
    } catch (e) {
      if (e instanceof iap.PurchasePending) return { pending: true, message: e.message }
      throw e
    }
  }

  const handleRestorePurchases = async () => {
    setIapBusy(true)
    setIapMessage('')
    try {
      const result = await store.restorePurchases()
      await applyIapResult(result)
      const restored = storeIAP === 'google' ? !!result?.googlePlan : !!result?.applePlan
      const restoredPlan = result?.plan || plan
      setIapMessage(restored
        ? `Restored: ${restoredPlan === 'family' ? 'Premium' : 'Plus'} is active.`
        : storeIAP === 'google'
          ? 'No Google Play subscription was found for this Google account.'
          : 'No Apple subscription was found for this Apple Account.')
      return { plan: restoredPlan, restored }
    } finally {
      setIapBusy(false)
    }
  }

  const handleManageSubscription = () => {
    const p = storeIAP === 'google' ? googleIap.openManageSubscriptions(plan) : iap.openManageSubscriptions()
    Promise.resolve(p).catch(e => console.error('[iap] manage:', e.message))
  }

  const goToReferences = () => { setReferencesReturnScreen(screen); setScreen('references') }

  // First tap must respond: show the pressed state at once, sign out locally
  // (instant SIGNED_OUT → splash), revoke on the server in the background.
  const [signingOut, setSigningOut] = useState(false)
  const handleLogout = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await signOutFast(supabase)
      setJustSignedOut(true)
    } catch (e) {
      console.error('[Old2New] Sign out error:', e.message)
    } finally {
      setSigningOut(false)
    }
  }

  // Called by AboutScreen only after the server has confirmed the account is
  // deleted. The local session is already invalid, so clear it the same way as
  // a sign-out, but confirm the *deletion* explicitly rather than "signed out".
  const handleAccountDeleted = async () => {
    try {
      await supabase.auth.signOut()
    } catch (e) {
      console.error('[Old2New] Post-deletion sign out error:', e.message)
    } finally {
      setJustDeletedAccount(true)
    }
  }

  // ── Startup session check screen ──────────────
  // Shown only while a saved session is being checked (see sessionCheck.js).
  if (!authChecked) {
    return (
      <SessionCheckScreen
        failed={sessionCheckFailed}
        onRetry={runSessionCheck}
        onSignIn={() => { setSessionCheckFailed(false); setAuthChecked(true) }}
      />
    )
  }

  // Render the homepage outside the mobile app shell so it fills the full browser width
  if (screen === 'splash') {
    return (
      <>
        <SplashScreen onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} isTWA={isTWA} />
        {(justSignedOut || justDeletedAccount) && (
          <div
            role="status"
            style={{
              position: 'fixed', left: '50%', bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
              transform: 'translateX(-50%)', zIndex: 1000,
              background: 'var(--text-primary)', color: 'white',
              padding: '12px 22px', borderRadius: 24, fontSize: 14, fontWeight: 600,
              boxShadow: '0 8px 24px rgba(0,0,0,0.22)', whiteSpace: 'nowrap',
              animation: 'fadeIn 0.2s ease',
            }}
          >
            {(() => { const m = signOutToastMessage({ justSignedOut, justDeletedAccount }); return m === ACCOUNT_DELETED_MESSAGE ? t('common.accountDeleted') : m ? t('common.signedOut') : null })()}
          </div>
        )}
      </>
    )
  }

  // Public, no-auth-required marketing/SEO pages — rendered outside the
  // mobile app shell (same pattern as splash) so they fill the full browser
  // width. No user data, no authenticated actions.
  if (screen === 'recipes-index') {
    return <PublicRecipesIndex onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  if (screen === 'recipe-public') {
    return <PublicRecipePage slug={publicRecipeSlug} onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  if (screen === 'blog-index') {
    return <BlogIndex onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  if (screen === 'blog-post') {
    return <BlogPostPage slug={publicBlogSlug} onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  if (screen === 'about-page') {
    return <AboutPage onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  if (screen === 'contact-page') {
    return <ContactPage onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  if (screen === 'references-page') {
    return <ReferencesPage onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  }
  // Website cookbook store — public, no sign-in, separate from app billing.
  if (screen === 'cookbooks-index') return <CookbooksIndex onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  if (screen === 'cookbook-page') return <CookbookPage slug={cookbookSlug} onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  if (screen === 'cookbook-thanks') return <CookbookThankYou onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  if (screen === 'cookbook-download') return <CookbookDownload onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />
  if (screen === 'cookbook-find') return <CookbookFind onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} />

  const renderScreen = () => {
    // Guard: unauthenticated users can only see landing, auth, and payment return screens
    if (!user && !['splash', 'signup', 'login', 'callback', 'success', 'cancel', 'recipe-share', 'reset-password'].includes(screen)) {
      return <SplashScreen onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} isTWA={isTWA} />
    }

    switch (screen) {
      case 'splash':
        return <SplashScreen onSignUp={() => setScreen('signup')} onLogin={() => setScreen('login')} isTWA={isTWA} />
      case 'signup':
        return <SignUpScreen onLogin={() => setScreen('login')} onHome={() => setScreen('splash')} />
      case 'login':
        return <LoginScreen onSignUp={() => setScreen('signup')} onHome={() => setScreen('splash')} />
      case 'onboarding':
        return <OnboardingScreen onComplete={handleOnboardingComplete} />
      case 'home':
        return (
          <HomeScreen
            recipeInput={recipeInput} onRecipeChange={setRecipeInput}
            selectedDiets={selectedDiets} onDietToggle={handleDietToggle}
            healthGoal={healthGoal} onHealthGoalChange={setHealthGoal}
            onTransform={handleTransform} isLoading={isLoading} error={error}
            savedRecipes={savedRecipes} onViewSaved={handleViewSaved}
            plan={plan} swapUsage={swapUsage} onUpgrade={() => { if (!isTWA || storeIAP) setScreen('pricing') }}
            transformLimit={transformLimit} dietaryPreferences={dietaryPreferences}
            onWhatSoundsGood={() => setScreen('suggest')} isTWA={isTWA} showUpgrade={!isTWA || !!storeIAP}
            onViewReferences={goToReferences}
            servings={servingsChoice} onServingsChange={handleServingsChoice}
          />
        )
      case 'results':
        return (
          <ResultsScreen
            result={transformResult} onSave={handleSaveRecipe}
            imageStatus={imageState.id === transformResult?.id ? imageState.status : 'idle'}
            onRetryImage={handleRetryImage}
            onShoppingList={() => setScreen('shopping')}
            onStartOver={handleStartOver} savedRecipes={savedRecipes}
            dietaryPreferences={dietaryPreferences}
            shareUrl={existingShareUrl(transformResult, shares)}
            onCreateShareLink={handleCreateShareLink}
            onStopSharing={handleStopSharing}
            onViewReferences={goToReferences}
            onChangeServings={handleChangeServings}
          />
        )
      case 'shopping':
        return <ShoppingListScreen result={transformResult} onBack={() => setScreen('results')} />
      case 'saved':
        return <SavedRecipesScreen recipes={savedRecipes} onView={handleViewSaved} onDelete={handleDeleteSaved} shares={shares} onCreateShareLink={handleCreateShareLink} onStopShareLink={handleStopShareLink} plan={plan} isTWA={isTWA} showUpgrade={!isTWA || !!storeIAP} onUpgrade={() => setScreen('pricing')} />
      case 'pricing':
        // iOS sells Plus/Premium via Apple IAP; the Android app via Google Play
        // Billing. An Android build without billing has no in-app purchases.
        if (isTWA && !storeIAP) { setTimeout(() => setScreen('home'), 0); return null }
        return (
          <PricingScreen
            plan={plan} swapUsage={swapUsage} onBack={() => setScreen('home')} user={user}
            appleIAP={appleIAP} storeIAP={storeIAP} appleProducts={appleProducts} appleProductsError={appleProductsError}
            onApplePurchase={handleApplePurchase} onRestorePurchases={handleRestorePurchases}
            onManageSubscription={handleManageSubscription} planSource={planSource}
          />
        )
      case 'references':
        return <ReferencesScreen onBack={() => setScreen(referencesReturnScreen || 'home')} />
      case 'callback': {
        const wrapStyle = {
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', minHeight: '100vh', textAlign: 'center',
          padding: 24,
          background: 'linear-gradient(160deg, var(--green-pale), var(--green-bg) 40%, white 100%)',
        }
        if (callbackStatus === 'success') {
          return (
            <div style={wrapStyle}>
              <div style={{ textAlign: 'center', maxWidth: 320 }}>
                <div style={{ fontSize: 64, marginBottom: 20, filter: 'drop-shadow(0 6px 16px rgba(34,197,94,0.4))' }}>🌿</div>
                <h2 style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
                  {t('common.emailVerifiedTitle')}
                </h2>
                <p style={{ fontSize: 15, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 28 }}>
                  {t('common.accountReady')}
                </p>
                <button
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={goToApp}
                >
                  {t('common.continueToApp')}
                </button>
              </div>
            </div>
          )
        }
        if (callbackStatus === 'error') {
          return (
            <div style={wrapStyle}>
              <div style={{ textAlign: 'center', maxWidth: 320 }}>
                <div style={{ fontSize: 56, marginBottom: 16 }}>⚠️</div>
                <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 10 }}>
                  {t('common.verificationFailedTitle')}
                </h2>
                <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.65, marginBottom: 28 }}>
                  {callbackError || t('common.verificationFailedFallback')}
                </p>
                <button
                  className="btn btn-primary"
                  style={{ width: '100%', marginBottom: 10 }}
                  onClick={() => { inCallbackRef.current = false; setScreen('login') }}
                >
                  {t('common.signIn')}
                </button>
                <button
                  className="btn btn-ghost"
                  style={{ width: '100%' }}
                  onClick={() => { inCallbackRef.current = false; setScreen('signup') }}
                >
                  {t('common.signUpAgain')}
                </button>
              </div>
            </div>
          )
        }
        return (
          <div style={wrapStyle}>
            <div style={{ fontSize: 56, marginBottom: 16, filter: 'drop-shadow(0 6px 16px rgba(34,197,94,0.4))' }}>🌿</div>
            <p style={{ fontSize: 13, fontWeight: 800, letterSpacing: 0.5, color: 'var(--green-dark)', marginBottom: 8 }}>
              Old2New
            </p>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', marginBottom: 8 }}>
              {callbackType === 'recovery' ? 'Verifying your reset link…' : callbackType === 'oauth' ? 'Signing you in…' : 'Verifying your email…'}
            </h2>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 24 }}>
              {callbackType === 'recovery' ? 'Setting up your new password…' : callbackType === 'oauth' ? 'Preparing your cookbook…' : 'Just a moment while we log you in.'}
            </p>
            <div className="loading-dots"><span /><span /><span /></div>
          </div>
        )
      }
      case 'about':
        return (
          <AboutScreen
            user={user} onLogout={handleLogout} signingOut={signingOut} onAccountDeleted={handleAccountDeleted}
            dietaryPreferences={dietaryPreferences}
            onSavePreferences={handleSaveDietaryPreferences}
            marketingEmailConsent={marketingEmailConsent}
            onSaveMarketingConsent={handleSaveMarketingConsent}
            onViewReferences={goToReferences}
            subscription={storeIAP ? {
              plan, source: planSource, store: storeIAP, busy: iapBusy, message: iapMessage,
              onViewPlans: () => setScreen('pricing'),
              onRestore: () => handleRestorePurchases().catch(e => setIapMessage(e.message)),
              onManage: planSource === storeIAP ? handleManageSubscription : undefined,
            } : undefined}
          />
        )
      case 'success':
        return (
          <PaymentSuccessScreen
            sessionId={stripeSessionId} onPlanUpdate={handlePlanUpdate}
            onContinue={() => { window.history.replaceState({}, '', '/'); setScreen('home') }}
          />
        )
      case 'cancel':
        return (
          <PaymentCancelScreen
            onBack={() => { window.history.replaceState({}, '', '/'); setScreen('pricing') }}
          />
        )
      case 'recipe-share':
        return (
          <RecipeShareScreen
            recipeId={sharedRecipeId}
            onSignUp={() => setScreen('signup')}
            onLogin={() => setScreen('login')}
          />
        )
      case 'suggest':
        return (
          <WhatSoundsGoodScreen
            dietaryPreferences={dietaryPreferences}
            onSelectIdea={handleSelectIdea}
            onBack={() => setScreen('home')}
            onViewReferences={goToReferences}
          />
        )
      case 'reset-password':
        return (
          <ResetPasswordScreen
            onSuccess={async () => {
              await supabase.auth.signOut()
              window.location.replace('/?login=reset')
            }}
          />
        )
      default:
        return null
    }
  }

  return (
    <div className="app">
      {showDisclaimer && <DisclaimerPopup onAgree={handleAgreeDisclaimer} />}

      {showUpgradeModal && (
        <UpgradeModal
          swapUsage={swapUsage}
          isTWA={isTWA}
          appleIAP={appleIAP} storeIAP={storeIAP} appleProducts={appleProducts}
          onApplePurchase={handleApplePurchase}
          onRestorePurchases={() => { setShowUpgradeModal(false); setScreen('pricing') }}
          onClose={() => setShowUpgradeModal(false)}
          onViewPlans={() => { setShowUpgradeModal(false); setScreen('pricing') }}
        />
      )}

      {isLoading && (
        <div className="loading-overlay">
          <div className="loading-overlay-icon">🌿</div>
          <h2>{t('common.transforming')}</h2>
          <p>{t('common.transformingSub')}</p>
          <div className="loading-dots"><span /><span /><span /></div>
          {showTryAgain ? (
            <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)', margin: 0 }}>
                {t('common.takingLonger')}
              </p>
              <button
                onClick={handleTransform}
                style={{
                  background: 'white',
                  color: 'var(--green-dark)',
                  border: '2px solid var(--green-light)',
                  borderRadius: 12,
                  padding: '10px 28px',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: 'var(--font)',
                  boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
                }}
              >
                {t('common.tryAgain')}
              </button>
              <button
                onClick={handleCancelTransform}
                style={{
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.75)',
                  border: 'none',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'var(--font)',
                  padding: '4px 12px',
                }}
              >
                {t('common.backToRecipe')}
              </button>
            </div>
          ) : (
            <button
              onClick={handleCancelTransform}
              style={{
                marginTop: 24,
                background: 'transparent',
                color: 'rgba(255,255,255,0.5)',
                border: 'none',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'var(--font)',
                padding: '4px 12px',
              }}
            >
              {t('common.cancel')}
            </button>
          )}
        </div>
      )}

      <main className={`screen ${!showNav ? 'no-nav' : ''} ${showMarketingBanner ? 'banner-visible' : ''}`}>
        {renderScreen()}
      </main>

      {showNav && (
        <BottomNav
          activeScreen={screen} onNavigate={setScreen}
          savedCount={savedRecipes.length} plan={plan} swapUsage={swapUsage}
          isTWA={isTWA} showPricing={!isTWA || !!storeIAP}
        />
      )}

      {showMarketingBanner && (
        <MarketingConsentBanner
          onYes={handleBannerYes}
          onMaybeLater={handleBannerMaybeLater}
          onDecline={handleBannerDecline}
        />
      )}

    </div>
  )
}
