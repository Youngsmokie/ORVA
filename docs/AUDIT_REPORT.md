# ORVA audit report

Date: 2026-12-24
Scope: ORVA marketplace in this repository (Next.js 15 App Router, embedded PGlite or Supabase Postgres, Supabase Storage/Auth bridge, Paystack Split Payments, Resend, WhatsApp Cloud API, OpenAI-compatible AI assistant). The ten sections below follow the audit brief.

## 1. What was inspected

- Repository state, `git status`, `.gitignore`, `.env.example` and the key names present in the local `.env.local` (values were never printed or committed).
- Storefront routes: `/`, `/shop`, `/product/[slug]`, `/cart`, `/checkout`, `/track`, `/account/**`, `/vendors/**`, `/support`, `/about`, `/contact`, policies, `sitemap.xml`, `robots.txt`.
- Admin panel routes and APIs under `/admin/**` and `/api/admin/**`, including products, orders, payments, refunds, settlements, deliveries, riders, vendors, customers, staff/roles/TOTP, support inbox, audit log, integrations and settings.
- Vendor portal and rider portal routes/APIs.
- Database schema, seed data, migrations and boot/sync hooks (`lib/server/schema-sql.ts`, `lib/server/seed.ts`, `lib/server/db.ts`, `supabase/migrations/0001`–`0004`).
- Payment, settlement and delivery logic (`lib/server/payments.ts`, `paystack.ts`, `settlements.ts`, `deliveries.ts`, `orders.ts`).
- Product catalogue data and photography: `scripts/fetch-product-photos.mjs`, `public/images/products/`, `docs/PRODUCT_IMAGE_CREDITS.md`.
- Running production server HTTP responses and the API-level E2E suite (`scripts/e2e.mjs`).
- Linked hosted Supabase project `skjsuyinnjzpeetpfekv` via the Supabase CLI and REST/Auth/Storage endpoints using the keys supplied in `.env.local`.

## 2. What was already working

- Existing ORVA visual identity (navy/cream, layout, header/footer, admin/vendor/rider shells) and the core marketplace flows.
- Storefront browse/search/filter, product detail, cart, checkout, guest order tracking and customer account pages.
- Vendor onboarding, approval, mock subaccount provisioning, private document upload and moderation.
- Mock payment checkout/replay/failure/expiry handling, commission and allocation records, refunds and reconciliation.
- Admin CRUD for products, categories, vendors, customers, orders, staff roles, TOTP 2FA, support inbox and settings.
- Supabase integration status endpoint, config alias handling, storage buckets and RLS migrations.
- Production build and typecheck pipeline.

## 3. What was missing or incomplete

- The seeded catalogue had only 18 demo products, and seeded product imagery was generated SVG placeholders rather than coherent photo files.
- Product images had no locally stored, documented stock-photo sources/credits.
- Hosted Supabase tables returned `42501 permission denied` for the server `service_role` key before migration `0004`.
- Runtime config did not accept Supabase’s newer key names (`SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`).
- The Admin nav linked to `/admin/reports`, but neither the page nor `/api/admin/reports` existed.
- Paid orders did not automatically get a delivery record on the logistics board.
- Customer order detail did not expose rider delivery status/milestones, and admin order detail had no delivery booking/assignment controls.
- The settlement notification link pointed to `/admin/payments?tab=settlements` instead of `/admin/settlements`.
- E2E coverage lacked riders, deliveries, settlements, reports and the Google sign-in redirect path.
- Docs did not reflect the 30-product catalogue, 60 local JPEG photos, migrations or Supabase verification results.

## 4. What was implemented

- **Catalogue expansion:** 12 additional products (total 30) added to `lib/server/seed.ts` with prices, variants, inventory, categories, vendors, descriptions and specs:
  lidded woven storage basket, hand-carved serving board, borosilicate glass carafe, tactile mechanical keyboard, slim 10,000 mAh power bank, USB-C multiport hub, hand-stitched card holder, canvas market tote, coffee tasting flight, ceremonial tea sampler, satin contour sleep mask, shea hand-nourishing cream.
- **Local product photography:** `scripts/fetch-product-photos.mjs` downloads licensed Pexels photos and renders optimized 1200×1200 JPEGs to `public/images/products/` — primary + alternate images for all 30 products (60 JPEGs total). Existing product SVG files were removed. Sources, photographers and Pexels IDs are documented in `docs/PRODUCT_IMAGE_CREDITS.md`; images are described as illustrative, not exact inventory photography.
- **Idempotent catalogue/photo sync:** `syncDemoProductPhotos` (`catalog_photos_v2`) and `syncExpandedCatalog` (`catalog_expansion_v1`) run from `lib/server/db.ts` after seeding, guarded by Postgres advisory locks, so existing local/hosted databases are upgraded once without touching admin-replaced product images.
- **Supabase config and grants:** runtime config now accepts both legacy and new Supabase key names; `supabase/migrations/0004_service_role_grants.sql` grants full server-role table privileges while keeping browser roles read-only under RLS.
- **Admin reports:** new `/admin/reports` page and `GET /api/admin/reports?range=7|30|90|365|all` return live aggregates for paid sales, net after refunds, ORVA/vendor/commission earnings, customer counts, daily sales, order statuses, payment mix, top products, vendor performance, refunds, deliveries, settlements and stock watch; CSV export on major tables.
- **Automatic delivery booking:** `finalizePaymentSuccess` calls `ensureDeliveryForOrder` after payment is confirmed (non-blocking, best-effort), so paid orders appear on the logistics board.
- **Rider delivery visibility:** `getOrderDetail` now includes the order’s delivery record and event timeline; customer order detail shows delivery status, rider name/vehicle (when assigned), address and milestone timeline.
- **Admin order-detail delivery panel:** shows delivery status/timeline and, for allowed roles, lets admins book, assign/reassign/unassign a rider, advance status, mark failed with reason, or cancel delivery.
- **Settlement link fix:** settlement notifications now link to `/admin/settlements`.
- **E2E coverage:** new section for riders, deliveries, settlements, reports and Google sign-in redirect; suite now 104 checks.
- **Docs:** README, `docs/TESTING.md`, `docs/KNOWN_LIMITATIONS.md`, `docs/SUPABASE.md`, `docs/ENVIRONMENT.md`, this audit report and `docs/PRODUCT_IMAGE_CREDITS.md`.

## 5. What was repaired

- Added `outputFileTracingRoot: process.cwd()` in `next.config.mjs` so a stray parent lockfile could not make builds trace the whole user profile.
- Fixed service-role table privileges on hosted Supabase via migration `0004` (applied to the linked project).
- Fixed the admin settlement notification link.
- Fixed runtime env alias resolution for Supabase publishable/secret keys and documented secret-free `.env.example` placeholders.
- Removed placeholder product SVGs in favour of real JPEG photography; updated seed/photo sync so old SVG URLs in seeded rows and order items are migrated once.
- Fixed delivery API wiring so payment confirmation creates a delivery record and rider/admin screens use the same live timeline.

## 6. Database changes

- **Schema (`SCHEMA_SQL` / migrations):** tables for settings, admins, sessions, customers, customer addresses, auth tokens, vendors, vendor status history, vendor documents, vendor subaccounts, categories, products, product images, product variants, carts, cart items, wishlists, orders, order items, vendor fulfilments, order status history, payments, payment allocations, commission records, refunds, reviews, notifications, support conversations, chat messages, audit logs, webhook events, login attempts, settlements, settlement items, riders, deliveries, delivery events and notification deliveries.
- **Hosted Supabase migrations applied** (all matched in `supabase migration list --linked`):
  - `0001_init.sql` — initial schema functions/objects.
  - `0002_rls.sql` — RLS enabled, deny-by-default policies, browser read-only.
  - `0003_storage.sql` — `orva-media` (public) and `orva-private` (private) buckets and storage policies.
  - `0004_service_role_grants.sql` — server `service_role` grants.
  - `20261223182047_new-migration.sql` — empty placeholder (0 bytes) recorded in migration history from creating a migration slot; no schema effect.
- **Hosted data state:** REST reads with the server key returned HTTP 200 for products, product_images, categories, vendors, orders, settlements, delivery_events and riders — **all tables have 0 rows**. `.env.local` has no `DATABASE_URL`, so the running app still uses embedded PGlite at `data/pglite`.
- **Local state:** fresh-database verification showed 30 products, 61 `product_images` rows (60 seeded JPEGs + 1 pre-existing uploaded image), 0 duplicate slugs, 0 SVG image rows, and settings markers `bootstrap`, `catalog_photos_v2`, `catalog_expansion_v1`. The original local database (30 products after sync) was restored after E2E verification.

## 7. Payment integrations

- **Paystack Split Payments:** implemented in `lib/server/paystack.ts`, `payments.ts` and `vendor-accounts.ts` — transaction initialize/verify, vendor subaccounts, dynamic split allocations, refunds, webhook signature verification and duplicate/event classification. **Not exercised against a live Paystack account** in this environment. Mock mode has been exercised end to end; the live-mode checkout/payment paths are unit/HTTP-tested only for validation and mock equivalents. Follow `docs/PAYSTACK.md` before going live.
- **Current mode:** `ALLOW_MOCK_PAYMENTS=true` and no `PAYSTACK_SECRET_KEY` in `.env.local`, so local checkout uses the clearly labelled mock gateway; mock payments never claim a Paystack split was applied (`splitApplied=false`, simulated allocations). No fake paid markings; browser never marks orders paid.
- **Vendor settlements:** implemented as a ledger with `pending_approval → approved → processing → paid/failed/cancelled`; admins record a payout reference after making the bank transfer. Nothing moves money automatically from this screen.
- **Resend, WhatsApp Cloud API, AI:** implemented with configuration checks and local fallbacks/skips when keys are absent. Not verified against live providers because no credentials are in `.env.local`.
- **Supabase Auth (Google):** Supabase project is reachable and Auth settings report email enabled, but the Google provider is not enabled in the hosted project, so `/api/auth/google` redirects back to `/login?oauth_error=…` until Google OAuth is enabled/configured.

## 8. Auth methods

- **Customers:** email/password registration and sign-in, email verification tokens, password reset, guest checkout/order lookup by order number + email, optional Google sign-in through Supabase Auth PKCE bridge (requires Google provider enabled in Supabase and allowed redirect URL `…/api/auth/google/callback`).
- **Admins/staff:** first-run setup with one-time `ADMIN_SETUP_TOKEN`, email/password login, role-based access (`super_admin`, `admin`, `support`), optional TOTP 2FA, staff creation/password reset/deactivation by super admin.
- **Vendors:** application, verification, email/password login, vendor-scoped dashboard APIs.
- **Riders:** created by admin with portal credentials, rider login, rider-scoped delivery list/status updates.
- **Sessions:** httpOnly cookie sessions stored server-side; CSRF origin checks on mutating admin/vendor/rider requests; rate limiting on auth endpoints.
- **Hosted Supabase health:** `/auth/v1/health` HTTP 200, `/auth/v1/settings` HTTP 200, JWKS endpoint HTTP 200 with 1 key. Email provider enabled; Google not enabled.

## 9. Tests passed

- `npx tsc --noEmit` — passed (after all code edits).
- `npm run build` (Next.js 15.5.31) — passed; compiled, lint/type checked, generated 29 static pages, compiled successfully.
- Fresh-database production server checks:
  - `GET /api/products?limit=60` → `total=30`, 30 items, all 30 primary `imageUrl`s are `.jpg`.
  - `GET /api/products/satin-contour-sleep-mask` → 2 images (`/images/products/satin-contour-sleep-mask.jpg`, `...-2.jpg`).
  - All 60 files in `public/images/products/` served over HTTP 200 with `image/jpeg` (`checked=60 bad=0`).
  - `GET /` → HTTP 200, 131,945 bytes, ORVA branding present.
- `node --check scripts/e2e.mjs` — syntax OK.
- `node scripts/e2e.mjs` against production build on fresh seeded PGlite DB (run `my0y04xx`) — **104/104 passed, 0 failed**, including the new riders/deliveries/settlements/reports/Google sections.
- Earlier E2E rerun on the restored original DB could not authenticate the pre-existing `admin@orva.local` (unknown password) and is not counted as a product regression; fresh-DB run is the verified result.

## 10. Credentials and manual configuration needed

1. **Supabase Postgres connection (primary DB):** add `DATABASE_URL` to `.env.local` using the session pooler URL (`postgresql://postgres.skjsuyinnjzpeetpfekv:<DB_PASSWORD>@aws-1-eu-west-1.pooler.supabase.com:5432/postgres`) with the database password from Supabase Dashboard → Project Settings → Database (URL-encode special characters). Not present today; without it the app runs on PGlite. Do not commit `.env.local`. Restart after adding and verify tables/seed data against hosted Postgres.
2. **Google OAuth:** enable Google provider in Supabase Dashboard → Authentication → Providers, set Client ID/Secret, and add redirect URL `https://<your-domain>/api/auth/google/callback` (plus localhost if needed).
3. **Supabase Auth URLs:** set Site URL and allowed redirect URLs for the deployed domain in Supabase Auth settings.
4. **Paystack live/test:** add `PAYSTACK_SECRET_KEY` (and public key if used) to `.env.local`/deployment; set webhook URL in Paystack dashboard to `https://<your-domain>/api/payments/webhook`; run `docs/PAYSTACK.md` checklist. Keep `ALLOW_MOCK_PAYMENTS=false` in production.
5. **Email:** add `RESEND_API_KEY` and verified sender/domain for real verification/reset/order emails.
6. **WhatsApp:** add Meta WhatsApp Cloud API token/phone number ID and approved templates if WhatsApp notifications are required.
7. **AI assistant:** add OpenAI-compatible base URL/API key/model if generative answers are required; otherwise the rules-based assistant remains active.
8. **Business details:** set real ORVA contact details, support hours, address, legal/business registration, social links and a verified WhatsApp number in Admin → Settings. The repo intentionally does not invent these.
9. **First admin / demo data:** existing local super admin is `admin@orva.local` (password was set in an earlier session; reset is needed if unknown). Hosted Supabase is empty; on first hosted boot, run `/admin/setup` with `ADMIN_SETUP_TOKEN` or provision a new admin via the documented flow. Set `SEED_DEMO=false` and replace illustrative product photos with real product photography before a real launch if desired.
10. **Deployment env:** set `APP_URL` to the public HTTPS URL, a strong `APP_SECRET`, `APP_ENV=production`, `ALLOW_MOCK_PAYMENTS=false`, and keep service keys server-only. Rotate any key that has been shared outside `.env.local`.
