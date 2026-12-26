# Recipe sharing — repair and enhancement (prepared 2026-12-26, NOT deployed)

Branch `feature/recipe-sharing` (worktree `~/old2new-share`), based on production `b566c20`
(Vercel deployment `dpl_4gQ2iZf5DweFzqvMsSu1KzzerKFW`, "Production (Current)" on 2026-12-26).
Nothing here is live. The database migration has not been run.

## What was wrong (found 2026-12-26)
1. **Every shared link showed "Recipe not found" to people.** The share screen was chosen on the
   first render, but the recipe id was only filled in a moment later. The page decided "not found"
   with no id and never reconsidered when the id and the recipe arrived. Facebook's preview was fine
   (a separate server path), so posts looked right but clicked through to a dead end.
2. **Sharing an unsaved recipe shared no link** (text only, which Facebook drops).
3. **Privacy:** with the public key anyone could list every shared recipe (9 rows, 4 customers) and
   read the full row: owner user id, the text the customer typed, dietary restrictions, health goals,
   image prompt, usage id. One shared recipe exposed restrictions + health goals.

## What changed
| Area | Change |
|---|---|
| Public page | `src/App.jsx` reads the link id on the first render; `RecipeShareScreen.jsx` resets on every id change and loads from `/api/public-recipe`. New layout: large photo, servings/times, nutrition per serving (only values that exist), ingredients, instructions, swaps, diet badges, Share / Copy / Image, subtle "Old2New Healthy Recipes · Same comfort. Made new. · old2new.app", compact invitation bar. |
| Privacy | `src/publicRecipe.js` is the single allow-list of public fields, used by the API, the Facebook preview and Copy Full Recipe. Excluded: user id, email, typed text, originalName, appliedRestrictions, detectedGoals, whyTheseSwaps, encouragement (free text written after reading the customer's profile), imagePrompt, usageId, shopping list, model metadata, anything unknown or nested. Images must be this project's public `recipe-images` URLs. |
| Public read | `api/public-recipe.js`: one recipe per request by its unguessable id, service role on the server, no listing/search, 60 req/min/IP, 30 s CDN cache so a stopped link dies fast. |
| Link previews | `middleware.js` → `src/linkPreview.js`: same sanitized data; adds og:image:alt, canonical, locale, `meta-externalagent`; stopped/private/unknown links get the generic Old2New card. |
| Sharing | `api/share.js` (signed-in): create-or-reuse (one active link per recipe), list my links, stop sharing. Never calls a model, never touches usage, profiles, plans or saved-recipe rows (except clearing `is_shared` on stop). Re-sharing after stop makes a NEW link id. Cap 1,000 active links per customer, 40 req/min. |
| App | `ShareActions.jsx` on the results screen right away (no save needed) and on the public page: **Share Recipe** (phone share sheet; desktop copies the link and shows Share on Facebook / Copy link), **Copy Full Recipe**, **Share Recipe Image** (real photo + small old2new.app corner mark, share sheet; download fallback), **Stop sharing**. Saved recipes show a "Shared" badge; links shared without saving are listed under "Your shared links" with Stop sharing. English + Spanish. |
| Database | `supabase/migrations/009_recipe_sharing.sql`: drops the public read policies on `saved_recipes`; creates `recipe_shares` (sanitized copy only, RLS on, no policies, anon/authenticated revoked, one active link per recipe, cascade on account delete). Safe to run twice. |
| Account deletion | `api/delete-account.js` also clears `recipe_shares` (cascade covers it anyway). |

Unchanged: pricing, plans, recipe allowances, usage counting, saved-recipe counts, account recovery task.

## Tests
- `npx vitest run`: **521 passed** (465 existing + 56 new): `publicRecipe.test.js` (allow-list with a
  recipe carrying a secret in every private field), `recipeSharingSql.test.js` (the real migration in
  PGlite: the exposure before, no anon/other-user reads after, owners keep access, RLS-only defence,
  one active link, re-share gets a new id, cascade, profiles untouched), `shareApi.test.js` (sign-in
  required, no duplicates, only `recipe_shares` touched, stop/reshare, cross-user protection,
  503 before migration), `sharingClient.test.js` (crawler HTML, client keys/fallback, image mark,
  screens in English/Spanish).
- `npm run build`: OK, 109/109 routes prerendered. Middleware bundles for the edge with no Node imports.
- Browser (local QA harness, real handlers, in-memory data, nothing production): existing link opens
  the recipe in the real app; unsaved recipe shares in one tap; tapping again reuses the link; stop →
  "Recipe not found"; re-share → new id; preview correct for live link and generic for stopped link;
  no private text on the public page; copied text verified; branded image 1024×1024 JPEG ~430 KB;
  390 px phone width, desktop, Spanish.

## Not yet verified (needs production or devices)
- Facebook Sharing Debugger against the new code (needs a reachable deployment).
- Installed Android app and iPhone share sheets, native image sharing on devices.
- Real Facebook post with Kim on computer and phone (no posting without Kim's approval).

## Apps
- **Web + Android (TWA)**: get everything when the web deploy goes live.
- **Shared links on iPhone** open in the browser (no universal links), so they are fixed by the web deploy.
- **iOS app**: the in-app new sharing buttons (share unsaved, copy, image, stop) need a new iOS build
  (the app bundles its own copy of the web code). The installed iOS app keeps working: its Share button
  marks a saved recipe shared, and those links now open correctly.

## Cost
None. Existing Vercel + Supabase; no new services, packages or paid APIs.

## Preview verification (2026-12-26, preview `dpl_B786HLjfxgV84GARNbywHWthbLmM`)
- Preview is protected by Vercel Authentication: anonymous requests get 302 to Vercel sign-in, so
  the public cannot reach it. Even signed in, it serves only the sanitized fields; `/api/share`
  needs a real customer session. No new data exposure.
- All 9 existing shared links, fetched as Facebook's crawler (`facebookexternalhit` user agent):
  correct recipe title, calories/diet description and recipe photo for every one.
- `/api/public-recipe` for all 9: 200 with exactly the 8 allowed keys; no private field names in
  any response. Unknown id, filter-injection attempt and empty id: 404.
- All 9 pages open the right recipe in a browser (previously "Recipe not found"). The Spanish
  pozole (the one recipe whose owner has restrictions + health goals saved) shows none of them.
- `originalName` repeats the customer's typed words in all 9 recipes, so it stays excluded
  everywhere. Public titles are the AI recipe title the customer saw; they naturally share dish
  words, and one ("GLP-1 Friendly Grandma's Mac and Cheese") keeps a family word.
- Facebook's own Sharing Debugger cannot test the preview: Facebook can't pass Vercel sign-in,
  and it follows `og:url` to old2new.app (production) anyway. The debugger run is therefore step 3
  of the deployment, on production, with "Scrape Again" for all 9 links.

## Deployment order (after Kim approves) — migration FIRST
1. Run `supabase/migrations/009_recipe_sharing.sql` in Supabase → SQL Editor (hjtwpyauadgfhdurbmdr).
   It is one transaction with a self-check: if `owner_all` is missing or any other read policy on
   `saved_recipes` exists, it stops and changes nothing. Then confirm the public key returns `[]`
   for `saved_recipes?select=id`. **This closes the exposure immediately.**
   Effect on the code still live for the next minutes: link previews show the generic Old2New card
   (people already get "Recipe not found" today). Saving, loading, deleting, "mark as shared",
   metrics and account deletion are unaffected (owner or service-role access).
2. Merge `feature/recipe-sharing` into `master` and push → Vercel production deploy (~1 min).
   Already verified against the live database on the preview.
3. Verify on production: Sharing Debugger "Scrape Again" for all 9 links; open each; share / copy /
   image / stop on desktop and phone; then the real Facebook test with Kim (no posting without her OK).

There is no moment with more exposure than today: step 1 removes it, and no step re-adds it.

## Rollback (never restores the exposure)
- Code: Vercel Instant Rollback to `dpl_4gQ2iZf5DweFzqvMsSu1KzzerKFW` (commit b566c20). With the
  migration in place, that old code degrades safely: generic link previews, "Recipe not found" pages
  (as today). No data is exposed and nothing else breaks. Fix forward and redeploy.
- Database: nothing needs undoing. `recipe_shares` is unused by the old code and can stay.
  Do NOT recreate `public_read_shared`/`public_read`; that would reopen the exposure.
  Removing the new table (`drop table public.recipe_shares;`) would kill new-style links and is only
  for Kim's explicit decision.
- If the migration's self-check stops in step 1, nothing changed; review the named policy before retrying.
