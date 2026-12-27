# Old2New iOS 1.1.0 — consolidated release (prepared 2026-12-27)

> **Final status 2026-12-27:**
> - **App Store:** 1.1.0 **build 15** submitted 16:28 MST, WAITING_FOR_REVIEW, release after approval (submission d1d84e1c…).
> - **Website:** deployed via PR #13 (fda816f). The build-15 plural fix (commit "singular/plural for sheets…") is on this branch, not yet on the website.
> - **Account migration:** done.
> - **Tests:** all physical-iPhone tests passed (see the Obsidian note "Old2New iOS 1.1.0 Release").
> - **Build 14:** uploaded, never submitted.

Branch `ios-release-1.1.0` (pushed, not merged). Based on production `b397fbf` plus the iOS
1.0.1/1.0.2 release branches, which had never been merged back to master. Nothing here is in
production and nothing has been sent to Apple.

Signed App Store IPA (exported locally, NOT uploaded):
`~/old2new-release-builds/1.1.0-14/export/App.ipa` (archive alongside). Version 1.1.0, build 14,
Apple Distribution (team Y4S56V3D4V), Capacitor 8.5.1. Live on the App Store: 1.0.2 (build 13).

## What is in 1.1.0 (everything since 1.0.2)

| Area | Change | Where |
|---|---|---|
| Serving sizes (new) | "How many servings?" 1 Just me / 2 Cooking for two / 4 Family meal / 6 Larger gathering on the Transform screen (default 4, remembered on the device). The recipe is written for that number. | `ServingsPicker.jsx`, `HomeScreen.jsx`, `api/transform.js` |
| Adjust after generating (new) | Servings picker on the results screen and on saved recipes; rescales on the device, no AI call, no recipe credit. Kitchen notes (pan size, cooking time, oven temperature, gentle seasoning, amounts in steps). | `src/servings.js`, `ResultsScreen.jsx` |
| Recipe sharing (from 2026-12-26) | Share Recipe (native share sheet), Copy Full Recipe, Share Recipe Image (branded), share without saving, Stop sharing, "Your shared links" on Saved, Facebook previews, public-data allow-list. | `ShareActions.jsx`, `shareClient.js`, `publicRecipe.js` |
| Faster start (from 2026-12-23) | Returning signed-in users: the session is confirmed before the sign-in page is shown. | `sessionCheck.js` |
| Server-side usage (from 1.0.2 + master) | Merged; unchanged behaviour. | `api/_lib/usage.js` |
| Sign-in fix (App Review 2.1(a), from 1.0.x branch) | Signing in from the Sign In screen always enters the app. This fix was in the iOS builds but never on the website; merging brings it to the web too. | `authState.js` |
| Owner allowance (account recovery prerequisite) | The owner's 250/month allowance is keyed by user id (still also by the old email), shared by server and app; the app shows the limit the server reports. | `src/planLimits.js` |
| Cookbook store | Website-only: its routes never open inside the installed apps, and the link stays hidden in the apps. | `App.jsx` |

### How scaling works
- `servingScale = { base, baseIngredients, baseShoppingList }` keeps the recipe as written; every
  rescale starts from it (no rounding drift) and choosing the original size restores it exactly.
  Recipes saved before 1.1.0 have no `servingScale`; their own amounts are the original.
- Practical measures: cups ¼ ⅓ ½ ⅔ ¾, spoons ⅛ ¼ ½ ¾, "¼ cup + 2 tbsp", tbsp→tsp, lb↔oz, g/ml
  rounding, "a pinch" below ⅛ tsp. Eggs, cloves, tortillas, slices stay whole (min 1); cans can be
  halved; package sizes in brackets are kept. Spanish units stay Spanish (taza, cucharada, gramos).
- Not linear: salt, spices, leavening, strong sauces increase ×(1 + 0.75·(f−1)) when making more
  (exact when making less); bay leaves/cinnamon sticks likewise; "to taste", pinch, dash, garnish,
  spray stay as written. Oils scale exactly so calories per serving stay accurate.
- Nutrition is per serving and does not change. Shopping list quantities scale; the list,
  copy, share text and print show "Servings: N".
- Saved recipe: a servings change is written to the saved copy (debounced). An active share link
  is refreshed with the new amounts (server reuse = refresh; no AI). Older is_shared links read
  the saved recipe directly.
- Ingredient edits on the results screen are kept as removed rows + added items, so rescaling
  keeps the edits, and an unedited list never triggers the paid `/api/sync-recipe`. After a save
  with edits, the edited list becomes the new original. The stored originals are not sent to
  `/api/sync-recipe`.
- Server: `servings` (1–12) is optional; older apps send nothing and nothing changes for them.
  If the server returns a different number (e.g. before this server is deployed), the app
  rescales to the chosen number itself — the iOS build works with the current production API.

## Unchanged (verified by tests / diff)
Pricing, plans (free 5 / wellness 50 / family 150), Apple/Google/Stripe billing code, saved
recipes and dietary preferences, translations other than the new `servings.*` keys, the
cookbook storefront, the anonymous legacy lane.

## Tests
- `npx vitest run`: **643 passed** (606 existing + 37 new in `__tests__/servings.test.js`):
  quantity parsing, fractions, unit conversion, Spanish units, whole items, cans, ranges,
  fixed/seasoning behaviour, plurals, whole-recipe scaling + exact restore, old recipes,
  rebase after edits, kitchen notes, public allow-list (no `servingScale` leaks), Copy Full
  Recipe / recipe text / printed recipe / shopping list show the servings, JSON round trip,
  en/es key parity, picker accessibility (labels, 64 pt), transform request (mocked model,
  older apps unchanged), owner allowance by user id, plan table unchanged.
- Visual (local harness, real components, no network): Transform screen and results at 320 and
  375 pt, English and Spanish; edit-then-rescale; shopping list.
- iOS simulator (iPhone 17, iOS 26.5), Debug build 1.1.0 (14), session already stored, no
  password typed, no generation, no data changed (`run-nocreds.sh servings`): Spanish and English
  picker labels, options 71 pt tall, choice kept across language change, saved recipe shows the
  servings control + Share Recipe / Copy Full Recipe / Share Recipe Image, About shows Restore
  Purchases and Delete Account. Restoring a signed-in session works with the merged start-up code.

## Not done — needs Kim
1. **Production web deploy** (merge `ios-release-1.1.0` → master): servings in the model request,
   shared allowance table, web sign-in fix, servings on the website. Recommended before the
   iOS submission; the iOS build does not depend on it.
2. **One paid test generation** with a chosen serving size (e.g. 2), after the deploy.
3. **Upload build 14 to TestFlight**, then on Kim's iPhone: sign in with password, Forgot password
   email → link opens the app → reset, subscriptions screen + Restore Purchases (sandbox),
   native Share sheet / Copy / Share Image, servings on a new and a saved recipe, Spanish.
4. **Facebook sharing joint test** (pending since 2026-12-26).
5. **App Privacy label**: no change needed for 1.1.0, but `docs/ios-app-privacy-disclosure.md`
   predates in-app purchases (says "no purchasing on iOS"). Check in App Store Connect that the
   label's Purchases answer matches the subscriptions sold since 1.0.
6. **Account email change** (kim@butiful.info → shopbutiful@gmail.com, user id dda9b514…): do it
   only after step 1 is live, so the 250 allowance follows the user id. Read-only check
   2026-12-27: Google sign-in only, no password, plan family (manual); no account exists yet for
   shopbutiful@gmail.com. Then "Forgot password" with the new email sets a password for iOS.
7. Screenshots: not required (existing ones remain accurate). Optional new one showing servings.
8. Submit for review (after Kim's final OK).

## Rollback
- Web: promote the current production deployment (b397fbf) in Vercel.
- iOS: 1.0.2 (13) stays live until 1.1.0 is released; release type can be manual.
