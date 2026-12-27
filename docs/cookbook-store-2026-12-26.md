# Old2New website cookbook store (old2new.app/cookbooks)

Status 2026-12-26: **built and tested on a private preview. NOT live.** Shopify, the domain,
production, the mobile apps and app billing are unchanged. Awaiting Kim's final manual
sandbox purchase and approval.

Branch `feature/cookbook-store` (worktree `~/old2new-cookbooks`), based on production `87da34e`.
Preview (Vercel Authentication, private): the latest `feature/cookbook-store` deployment.

## What it does
- `/cookbooks`: all five books, $12.99 each, with real covers. `/cookbooks/<book>`: description,
  sample pages, what's inside, Buy. English + Spanish page text (the books themselves are English).
- One-time Stripe Checkout with no account or subscription. The price comes from the server catalog
  (`src/data/cookbooks.js`).
- Stripe Tax (pay-as-you-go, no monthly fee) behind `COOKBOOK_STRIPE_TAX=on`. Tax code
  `txcd_10302000` (downloadable digital books with permanent rights). Tax is added on top of $12.99
  only where the business is registered.
- Delivery: the thank-you page confirms with Stripe and shows Download. An email goes from
  cookbooks@old2new.app (Resend) with a reusable link `/cookbooks/download?t=<token>`.
- PDFs: PRIVATE Supabase bucket `cookbooks`. Each download is a 10-minute signed URL, with at most
  50 downloads per order.
- `/cookbooks/find`: emails a buyer their links again. It never reveals who bought and is rate limited.
- Hidden in the iOS and Android apps (store billing rules). A Cookbooks link was added to the website
  nav and footer.
- old2newcookbook.com redirects in `vercel.json` (inactive until DNS points to Vercel). Every
  `/products/<handle>` goes to its book page; everything else goes to `/cookbooks`.

## Server pieces
`api/cookbooks/{checkout,confirm,webhook,access,recover}.js` and `api/_lib/cookbookStore.js`.

Database migration `010_cookbook_store.sql` (applied 2026-12-26, additive):
- `cookbook_orders`: server-only (RLS, no policies). Stores the token hash only.
- private bucket `cookbooks`.

The app subscription code (`api/webhook.js`, `api/create-checkout.js`, entitlements, usage,
CookbookPDF, PricingScreen, iOS and Android) is byte-for-byte unchanged.

Environment variables (Preview, `feature/cookbook-store` only):
- `COOKBOOK_STRIPE_SECRET_KEY` (sk_test, added by Kim)
- `COOKBOOK_LINK_SECRET`
- `COOKBOOK_STRIPE_TAX=on`

A live key is refused outside production.

## Files in the bucket (verified byte-for-byte)
| Object | Source backup | Size |
|---|---|---|
| comfort-food-made-new.pdf | Comfort_Food_Made_New.pdf | 14.3 MB |
| high-protein-made-simple.pdf | High_Protein_Made_Simple_Old2New_Cookbooks_REPLACEMENT.pdf | 22.5 MB |
| diabetic-friendly-favorites.pdf | Old2New_Diabetic_Friendly_Favorites_FINAL_web-compressed.pdf | 10.7 MB |
| glp-1-friendly-favorites.pdf | GLP-1-Friendly-Favorites-Old2New-Cookbook.pdf | 11.9 MB |
| mediterranean-made-easy.pdf | Mediterranean Made Easy.pdf | 14.6 MB |

The Diabetic-Friendly compressed copy was re-saved with macOS PDFKit:
- all 110 pages, identical text (58,114 characters)
- an average pixel difference of 0.24/255 across all pages
- the 70 MB original is kept untouched in the backup

## Test results (2026-12-26)
- Unit and integration: **596/596** vitest, including 46 cookbook tests (API, migration in PGlite,
  redirects for every link in use, pages in EN/ES).
- Local end-to-end harness: **80/80** (`docs/qa/cookbook-store-e2e-results-2026-12-26.json`).
  - The real handlers run with stand-ins for Stripe, Supabase and Resend.
  - Five purchases, AZ taxed and NY untaxed.
  - Downloads match the backups by SHA-256.
  - Declined card, insufficient funds and cancel each create no order.
  - Webhook replays and a refreshed thank-you page cause no duplicates. A forged webhook is rejected.
  - A link expires after 10 minutes and is reissued.
  - Tampered and made-up links, books outside the order and the public bucket URL are all refused.
  - Recovery gives the same answer for strangers and is rate limited.
- Browser: desktop, 390 px phone, English and Spanish.
  - Found and fixed: the thank-you page hid the download button. A regression test was added.
  - Found and fixed: server messages appeared in English on Spanish pages.
- Preview (real services):
  - 14 pages load (200).
  - Real Stripe sandbox checkouts open for all five books.
  - Stripe's cancel link returns to the book page.
  - Security refusals hold on the preview.
  - Existing app: health check, subscription checkout needs sign-in (401), and the subscription
    webhook rejects unsigned requests.
  - Anonymous visitors get a 302 (private).
- Bucket privacy, tested from outside with the public key:
  - every public URL is refused
  - listing returns `[]`
  - signing is refused
  - `cookbook_orders` gives 42501

## Kim's manual sandbox purchase (2026-12-26)
- Mediterranean Made Easy bought with test card 4242: all 110 pages downloaded and the email arrived.
- Found: the email's "Download your cookbook" button opened the live app. On the thank-you page the
  browser sends no Origin header (same-origin GET), so the link fell back to `https://old2new.app`,
  which doesn't have the store yet. Fixed in `2dcb49f`: links now use the host the buyer is on,
  still restricted to old2new.app or this preview. Regression tests added (598 tests pass).
- Resent the purchase email from the fixed preview, and sent a Find My Cookbooks recovery email to
  the same address. Both should link to the preview.
- In production both paths link to `https://old2new.app`, which is correct there.

## Still needs Kim
1. One manual sandbox purchase on the preview (Arizona address), to check tax, the thank-you page,
   the email, the download and recovery.
2. Decisions before go-live (see below).

## Go-live checklist (only after Kim approves)
1. Merge `feature/cookbook-store` to master, which deploys production.
2. In Stripe (live), add a webhook destination `https://old2new.app/api/cookbooks/webhook` for
   `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Put its signing
   secret in Vercel Production as `COOKBOOK_STRIPE_WEBHOOK_SECRET`.
3. Add `COOKBOOK_LINK_SECRET` (new random value, done 2026-12-26) and `COOKBOOK_STRIPE_TAX=on` in
   Production. Production gets its own least-privilege key, `COOKBOOK_STRIPE_SECRET_KEY` (a live
   restricted key `rk_live_`, pasted by Kim). It must not fall back to the app's `STRIPE_SECRET_KEY`.
   - Permissions: **Checkout Sessions = Write** (covers create and retrieve). Everything else is None.
     The cookbook code calls only `checkout.sessions.create` and `checkout.sessions.retrieve`;
     the webhook signature check is local.
   - Stripe's docs don't say whether inline `price_data`/`product_data`, `automatic_tax` or Checkout
     customer creation need more permissions. Prove this first with a sandbox `rk_test_` key on the
     preview, then give the live key exactly the permissions shown to work.
4. Add live tax registrations in Stripe for the states where Kim is registered (Kim or her
   accountant decides). Without registrations, Stripe charges $0 tax and no Stripe Tax fee.
5. Kim makes one real $12.99 purchase, which can be refunded.
6. Point old2newcookbook.com DNS (Namecheap) to Vercel and add the domain to the project. Verify
   the redirects live.
7. Delete test rows (`livemode = false`) from `cookbook_orders`.
8. Kim downloads anything else she wants from Shopify, then deactivates only the cookbook store.

## Production configuration (2026-12-27, Kim approved launch)
- **Vercel Production** (Secret, Production only):
  - `COOKBOOK_STRIPE_SECRET_KEY`: live restricted key "Old2New Cookbook Store — Production", Checkout Sessions = Write only, pasted by Kim
  - `COOKBOOK_STRIPE_WEBHOOK_SECRET`: pasted by Kim
  - `COOKBOOK_LINK_SECRET`
  - `COOKBOOK_STRIPE_TAX=on`
  - The app's `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and price IDs are untouched.
- **Least privilege:** proven on the preview first with a sandbox `rk_test_` key that had only Checkout Sessions = Write. All 5 checkouts with tax worked, and confirm worked.
- **Stripe live webhook:** `we_1UrH4v…` "Old2New Cookbook Store" → `https://old2new.app/api/cookbooks/webhook`, for `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
  - The Hook Line & Zinger and FreshFix (app) destinations are untouched.
  - The app webhook ignores one-time sessions (`api/webhook.js:74`).
- **Stripe Tax:** Arizona registration added by Kim (Standard, state-administered, started 2026-12-27 13:27 UTC). Stripe's "Needs attention" clears once a cookbook checkout calculates tax.
  - **Account identity:** the account's legal name is "Kimberly Wallace" (individual), and it was left unchanged at Kim's request. Kim confirmed which license applies.
  - **Dashboard-created items:** "Use automatic tax" for Dashboard-created items is on (left as is). It affects only invoices, links and subscriptions created by hand in the Dashboard.
  - **Other code:** no app, HLZ, SP, SCP or x402 code uses automatic tax, so existing subscriptions are unaffected.
- **Rollback point:** production deployment `old2new-o5ky2av47` (commit `87da34e`). Promote it back in Vercel if needed. The cookbook env vars are harmless to the old code.

## Notes and concerns
- The Stripe account is shared with Hook Line & Zinger. Its public name shows "Kimberly Wallace" on
  checkout and statements. Tax registrations are account-wide.
- Card, Cash App Pay, Klarna and Bank are offered because they are enabled account-wide in Stripe.
- Shopify had only 2 orders (Kim's $0 tests) and 7 contacts, so no buyer needs migrating. Recovery
  supports imported orders if any appear.
- Sandbox: a test Arizona tax registration was added (no fees, no live effect).
