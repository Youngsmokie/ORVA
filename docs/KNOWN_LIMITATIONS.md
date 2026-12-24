# Known limitations & what is not verified

This is an honest list of what is finished, what is implemented but not exercised against live
providers, and what is deliberately out of scope. It is kept current with the code in this
repository.

## Verified vs. not verified

| Area | Status in this build |
| --- | --- |
| Storefront, shop filters, product pages, cart, checkout, account, support chat, policies, SEO routes | Implemented; exercised via HTTP E2E and page fetches against a running local server (PGlite + mock payments). No browser-automation visual regression suite. |
| Admin panel (all sections), vendor portal, roles, TOTP 2FA, audit log | Implemented; exercised by `scripts/e2e.mjs` against a real running server. |
| Paystack live/test API (init, verify, subaccounts, dynamic splits, refunds, webhooks) | Implemented to the documented API contract; **not exercised against a live Paystack account** because no keys were available in the build environment. Mock mode is fully tested; webhook HMAC verification and rejection paths are tested. Run the checklist in [`PAYSTACK.md`](PAYSTACK.md) with test keys before going live. |
| Supabase hosted project (auth, storage, RLS, REST) | Linked hosted project `skjsuyinnjzpeetpfekv` was checked live with the keys in local `.env.local`: Auth health/settings and JWKS returned 200 (email provider enabled, Google provider **not** enabled); Storage buckets `orva-media` (public) and `orva-private` (private) exist; all five migrations are applied (`0001`–`0004` + `20261223182047`); after `0004_service_role_grants.sql` the server `service_role` key reads products, product_images, categories, vendors, orders, settlements, delivery_events and riders over REST (200). **All hosted tables contain 0 rows** and no upload/download smoke test was run against hosted buckets. |
| Supabase Postgres as primary database | Implemented (`pg` Pool when `DATABASE_URL` is set, same schema as PGlite). Linking data is ready (`supabase/.temp/pooler-url` → `aws-1-eu-west-1.pooler.supabase.com:5432`, user `postgres.skjsuyinnjzpeetpfekv`), but `.env.local` has **no `DATABASE_URL`** yet, so this checkout still runs on embedded PGlite. Add the session-pooler URL with the database password from the Supabase dashboard to move storage to hosted Postgres. |
| Supabase Storage & Realtime | Server-side service-role integration, bucket checks and local fallbacks are implemented; bucket existence was verified live, but upload, signed URL, private download and Realtime broadcast against the hosted project were not exercised. See [`SUPABASE.md`](SUPABASE.md). |
| Supabase RLS policies (`0002_rls.sql`, `0003_storage.sql`) | Applied to the hosted project through the migration history; browser `anon` role is read-only and denied writes by policy. Negative anonymous-write checks against the hosted REST endpoint were not run in this environment. |
| Email (Resend) and WhatsApp (Meta Cloud API) | Delivery code and logging exist; without credentials messages are logged as `skipped` and verification/reset links are returned in dev responses only (`devVerifyUrl`, `devResetUrl`). Real provider delivery is untested. |
| AI shopping assistant | Works with any OpenAI-compatible endpoint when `AI_API_KEY` is set; otherwise a deterministic rules assistant answers from database records. Live model responses are untested here. |

## Product & commerce scope

- **Currency**: GHS only. Prices are stored in minor units (pesewas) and formatted as `GH₵`.
- **Delivery pricing**: a standard fee, an optional free-delivery threshold (which waives the
  standard fee, not the regional surcharge) and per-region surcharges for all 16 Ghana regions.
  There is no live carrier rate calculation, weight/dimension-based pricing, or pickup-point
  network beyond the pickup option configured in settings.
- **Delivery estimates**: the business-day window shown on product pages/checkout is derived from
  the single configured `deliveryEstimate` setting; it is an estimate, not a guaranteed carrier
  SLA or per-vendor/per-region date.
- **Shipping labels/tracking**: couriers and tracking numbers are entered manually by vendors or
  admins. There is no carrier API integration or printable label generation.
- **Tax**: one configurable percentage rate applied at checkout; no region-specific or
  inclusive-tax rules.
- **Returns**: the return window, returns policy and admin refunds exist; there is **no
  self-service RMA workflow** (customer-initiated return requests, return labels, pickup
  scheduling, or automatic restocking triggers). Customers contact support and an admin issues
  the refund, optionally restocking.
- **Search**: SQL `ILIKE` matching on product name, descriptions, category and vendor name, with
  filters (category, price, availability, rating, independent sellers, sale, sort). No fuzzy
  matching, synonym expansion, personalised ranking or typo correction.
- **Variants**: each product supports up to two option dimensions (e.g. Size / Colour) with a
  price, stock, SKU and active flag per combination. There is no per-variant image, barcode, or
  arbitrary option count. Option availability is derived from the variant `is_active` flag and
  stock.
- **Product content**: brand and specification rows are supported (edited in the vendor/admin
  product editor, shown in the product page's Specifications tab). There is no rich-text/WYSIWYG
  description editor (plain text with paragraphs) and no product Q&A section.
- **Wishlist**: single default list per signed-in customer; no multiple lists or sharing.
- **Carts**: guest carts are tied to a signed cookie and claimed when the guest signs in or
  registers with the same email; merging two separate guest carts across devices is not possible.
- **Gift cards, loyalty points, coupons/promo codes, subscriptions**: not implemented. Sale
  pricing is per product via compare-at price.
- **Multi-language / multi-currency**: English only; no RTL support.

## Payments & payouts

- ORVA uses Paystack **dynamic flat splits** per transaction (vendor share = line total −
  commission; remainder stays with ORVA, `bearer_type: "account"`). This is by design; there is no
  separate wallet/ledger payout scheduler. Vendor earnings views reflect paid orders,
  commission records and allocations.
- Mock payments (`provider = "mock"`) never claim a split: `split_applied` is `false` and
  allocations are marked `simulated`/`is_mock`. They move no real money.
- Refunds are initiated by admins from the order page. Live refunds stay `processing` until
  Paystack confirms and can be reconciled from the Refunds page or the order. There is no
  automatic webhook-driven refund reconciliation beyond re-verification/reconcile actions, and
  ORVA does not attempt to move money back out of vendor subaccounts itself.
- Paystack fee bearing is configured as ORVA (`bearer_type: "account"`); per-transaction fee
  recovery from vendors (e.g. fee pass-through) is not modelled beyond the configured commission.
- In payouts, a vendor must be approved with an active Paystack subaccount before their products
  can be bought (live mode). Suspended/unapproved vendors are excluded from the storefront.
- Paystack webhooks cannot reach `localhost`; use a tunnel (ngrok/cloudflared) and set `APP_URL`.
- Subaccounts created with test keys are not valid with live keys; recreate/refresh subaccounts
  after switching to live keys (Admin → Vendors).

## Platform & operations

- **PGlite** is for local evaluation only: single process, no high availability, no network
  access. If the process is killed mid-write the data directory can occasionally fail to reopen
  (`PGlite failed to initialize properly`); a clean stop is advised. Production must use
  `DATABASE_URL` (Supabase Postgres).
- **Serverless hosting**: requires Supabase Postgres + Supabase Storage and env-based credentials.
  Runtime-entered Supabase credentials and local uploads rely on a persistent writable `data/`
  directory and are unsuitable for ephemeral filesystems.
- **Realtime**: server-side broadcast to Supabase Realtime is implemented and non-critical.
  Portal pages refresh from the database (on load/actions and periodic polling in inbox views);
  no shipped client subscribes to Supabase Realtime channels yet. Browser config (URL + anon
  key) is reported only in the admin status payload.
- **Rate limiting** is database-backed, fixed window, keyed on IP/email and the
  `X-Forwarded-For` header. Behind a proxy, ensure the proxy sets/overwrites `X-Forwarded-For`;
  otherwise clients can influence the key.
- **CSRF**: mutations check the `Origin` header when present and reject cross-origin values.
  Requests without an `Origin` header (server-to-server, curl) pass this check, which is
  intentional for webhooks/cron; session cookies are `SameSite=Lax` and `HttpOnly`. A strict
  `Content-Security-Policy` and Trusted Types are not configured (basic security headers are).
- **2FA**: TOTP is optional per admin, not enforced by policy. Recovery codes are not generated;
  if a super admin loses their authenticator, recovery requires database/ops access.
- **Sessions**: opaque tokens in `HttpOnly` cookies, hashed in the `sessions` table. There is no
  "sessions/devices" management UI for customers (staff deactivation and password reset revoke
  sessions).
- **Audit log**: append-only application table; there is no tamper-evident/WORM storage.
- **Order stock reservation**: expired unpaid orders release reserved stock via
  `/api/cron/maintenance` (schedule it) and opportunistically on dashboard/checkout loads.
  Payment/cancellation races are handled inside DB transactions, but concurrent checkouts on the
  last unit rely on row updates; heavy flash-sale concurrency has not been load-tested.
- **Notifications**: in-app, email (Resend) and WhatsApp (Cloud API) only; no SMS or push.

## Content, design & Jumia research

- ORVA's own design system is preserved. Jumia was used only as a **functional research
  reference** (public pages via read-only fetches); no Jumia code, APIs, assets, branding, copy
  or data were copied or embedded, and the ORVA identity, navigation and visual language were not
  replaced.
- **Product imagery**: seeded demo products use curated editorial stock photos from Pexels
  (free Pexels License), rendered to consistent 1200×1200 JPEGs by
  `scripts/fetch-product-photos.mjs` and stored locally in `public/images/products/`. They are
  generic illustrative shots, not photos of the exact demo inventory — replace with real product
  photography in Admin → Products before launch. Source credits are in
  [`PRODUCT_IMAGE_CREDITS.md`](PRODUCT_IMAGE_CREDITS.md). Category and hero artwork remains local
  vector/illustration assets. There is no CDN image resizing pipeline; admin-uploaded images are
  served from local/Supabase storage with browser-side CSS sizing.
- The public site has no customer-generated photo uploads in reviews (text + rating only).
- Contact, legal, social and registration details default to blank/bracketed placeholders and
  must be filled in Admin → Settings; the policy pages are templates and should be reviewed by
  qualified counsel before launch.
- No cookie-consent banner or analytics integration is bundled.
- **Accessibility**: semantic landmarks, labels, focus-visible styles and aria attributes are
  used throughout; no formal WCAG 2.2 audit or screen-reader testing has been performed.
  Keyboard navigation, zoom and focus states are implemented for the gallery, variant chooser and
  forms, but expanded end-to-end browser testing is recommended before launch.
- **Testing harness**: `scripts/e2e.mjs` is an API-level end-to-end suite (no browser
  automation, no unit-test runner). Visual regressions, CSS breakpoints and third-party browser
  differences need manual or Playwright-style coverage in your CI.
- **Localized dates/currency formatting** use `en-GB` and GHS conventions; time zones for
  business-day estimates use the server's local time.

## Third-party services requiring your accounts

| Service | Without it |
| --- | --- |
| Paystack | Mock gateway only (if allowed); no live payments/splits/refunds. |
| Supabase | Embedded PGlite DB, local disk uploads, no Realtime broadcast. |
| Resend | Emails are logged as skipped; links are surfaced in dev API responses. |
| Meta WhatsApp Cloud API | WhatsApp notifications are skipped. |
| OpenAI-compatible AI endpoint | Rules-based assistant answers from real database records only. |

See [`ENVIRONMENT.md`](ENVIRONMENT.md) for every variable and [`TESTING.md`](TESTING.md) for what
the automated suite covers.
