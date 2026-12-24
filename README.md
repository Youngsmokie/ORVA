# ORVA — Multi-Vendor Marketplace

> **More to Discover.** A complete, production-ready multi-vendor e-commerce marketplace for Ghana:
> customer storefront, vendor portal, admin panel, Paystack split payments, Supabase integration
> (Postgres, Storage, Realtime), AI-assisted support chat with a human inbox, notifications and SEO.
>
> Designed around the ORVA visual language — deep navy `#0b1b2b`, warm cream `#f3eee6`, editorial
> one modern type family (Inter) across headings, body copy, prices and dashboard figures, with tabular numerals for all amounts.

---

## Table of contents

1. [What's inside](#whats-inside)
2. [Quick start (local)](#quick-start-local)
3. [Demo accounts](#demo-accounts)
4. [Admin setup](#admin-setup)
5. [Payments in plain English](#payments-in-plain-english)
6. [Supabase integration](#supabase-integration)
7. [Architecture](#architecture)
8. [Project structure](#project-structure)
9. [Scripts](#scripts)
10. [Documentation](#documentation)
11. [Security highlights](#security-highlights)
12. [Known limitations](#known-limitations)

---

## What's inside

### Storefront (customer-facing)

- **Home** — hero, category tiles (Home & Living / Electronics / Gifts / Lifestyle), featured products,
  new arrivals, best sellers, offers, testimonials from real reviews, brand strip and footer.
- **Shop** — full catalogue with search, category, price range, availability, customer rating,
  independent-seller filter, sort, pagination and shareable filter URLs; responsive filter drawer
  on mobile.
- **Product pages** — enhanced gallery (thumbnails, hover zoom, fullscreen lightbox, arrows,
  counter, touch swipe), variant chooser with per-combination price/stock/SKU, unavailable
  combinations disabled and a variant price/stock table, price range with compare-at discount,
  regional delivery estimator (surcharge + estimated business-day window), tabbed Description /
  Specifications (brand + specification rows) / Reviews / Delivery & returns, inline review form
  for eligible buyers, share button, vendor card, related products (same category → same vendor
  → popular), stock awareness, add to bag, buy-now and wishlist.
- **Bag & checkout** — multi-vendor cart grouped by vendor at checkout, delivery or pickup, address book,
  guest checkout (optional account creation), tax and delivery rules from settings (standard fee,
  free-delivery threshold and per-region surcharges), regional surcharge and estimated delivery
  window shown at checkout, stock reservation with timed release of unpaid orders.
- **Payments** — Paystack redirect or clearly-labelled local mock mode. The success page never marks an
  order paid: only server-side verification (verify API or signed webhook) does.
- **Order tracking** — signed-in order history and a guest "track order" lookup by order number + email;
  full status timeline, payment and refund state, vendor fulfilments.
- **Account area** — profile, addresses, orders, wishlist, notifications.
- **Auth** — register, sign in, forgot/reset password, email verification; guest records are claimed
  when a guest later registers with the same email.
- **Support** — AI shopping assistant (OpenAI-compatible, with a strict rules-based fallback) that can
  look up real orders and products, plus one-tap handover to a human and an `orva:open-chat` event used
  by "Message us" buttons.
- **Content** — About, Contact (delivered into the admin support inbox), Support/FAQ, policies
  (Privacy, Terms, Returns & Refunds, Shipping), 404/error/loading states, `sitemap.xml` and `robots.txt`.
  Contact/legal details are intentionally blank placeholders until configured in admin settings.
- **Vendor public pages** — vendor directory and individual storefronts.

### Vendor portal (`/vendor`)

- Application flow with validation, email verification, status tracking (pending / more info / approved /
  rejected / suspended) and clear next steps.
- Dashboard with real, database-derived metrics: earnings, gross sales, commission, paid orders, 30-day
  performance, pending fulfilments, low stock, product status and recent orders.
- Products — create/edit with image uploads, brand, specifications, variants, stock management,
  sale pricing, delivery info and status; listings pass through ORVA moderation before going live;
  low-stock alerts.
- Orders — per-vendor fulfilments with processing → shipped (courier + tracking) → delivered updates.
- Reviews, earnings/payout transparency (commission breakdown), store profile (logo, description,
  policies), Paystack settlement details and compliance documents (uploaded to private storage).
- In-app notifications for new orders, approvals, rejections and payouts.

### Admin panel (`/admin`)

- **Dashboard** — real KPIs (gross/net revenue, refunds, orders, commission, vendor earnings, customers),
  14-day sales series, needs-attention queue, recent orders/payments/audit and top products/vendors.
- **Orders** — filterable list, full order detail: items with per-vendor commission breakdown,
  fulfilments, payments with honest split state, vendor allocations, refunds with reconciliation,
  status transitions with notes, status history, webhook attempts.
- **Products** — moderation queue (pending / approved / rejected with reason), search and filters,
  full product editor, feature/unfeature, publish/unpublish, stock adjustments.
- **Categories** — create, edit, reorder, activate/deactivate, delete.
- **Vendors** — applications with status tabs, profile and compliance documents (served privately),
  approve/reject/more-info/suspend, Paystack subaccount creation/refresh, commission override,
  settlement bank details, monthly sales.
- **Customers** — search/filter, 360° view (orders, spend, addresses, reviews, conversations), suspend/reactivate.
- **Payments & splits** — every transaction with provider/mode, status, fees, split-applied flag,
  vendor allocations, re-verification, webhook log and refund summary.
- **Refunds** — ledger of refund requests with provider responses and reconciliation.
- **Support inbox** — conversation list with filters and auto-refresh, full transcript, customer order
  context, reply as agent, assign to me, resolve/reopen.
- **Settings** — store identity, contact/social links, announcement bar, commerce rules (commission rate,
  delivery fee, free-delivery threshold, per-region delivery surcharges for all 16 Ghana regions,
  tax, return window, low stock, delivery estimate, pickup), notification preferences, and
  integration status cards.
- **Supabase Integration** — live health checks, database/storage/realtime status, connection test,
  secure credential entry (server-side, encrypted at rest), remove/clear, bucket creation, setup steps.
- **Team & roles** — super-admin-only staff management: add members, change roles, deactivate/activate,
  reset passwords.
- **Audit log** — append-only, filterable by actor type, action category, search and pagination, with
  expandable metadata.
- **My account & 2FA** — profile name, password change, TOTP setup/enable/disable for authenticator apps.

### Platform

- **Roles** — `super_admin`, `admin`, `support` with server-enforced permissions and UI affordances.
- **Own auth** — scrypt password hashing, opaque session tokens stored as SHA-256 hashes in the
  database, `HttpOnly` cookies, CSRF origin checking on mutations, rate limiting, login lockout,
  optional TOTP 2FA for admins, email verification/reset tokens, append-only audit log.
- **Database** — Supabase PostgreSQL in production via `DATABASE_URL`; zero-config embedded PGlite
  locally with the exact same schema. Idempotent DDL auto-applied on boot; FKs, constraints and indexes.
- **Storage** — Supabase Storage (`orva-media` public, `orva-private` private) when configured, otherwise
  local disk behind `/api/media/…`. Uploads are magic-number validated and size-limited.
- **Realtime** — Supabase Realtime broadcast when configured, with in-process/live refresh fallback.
- **Notifications** — in-app notifications for customers, vendors and admins; optional email (Resend) and
  WhatsApp (Meta Cloud API) delivery when configured. Every delivery attempt is logged.

---

## Quick start (local)

Requirements: **Node.js 20+** and npm. No database server is needed for local evaluation.

```bash
# 1. Install dependencies
npm install

# 2. Create your local environment file
cp .env.example .env.local        # Windows: copy .env.example .env.local

# 3. Generate a strong APP_SECRET and paste it into .env.local
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 4. Start the dev server
npm run dev
```

Open <http://localhost:3000>.

For a local **demo with realistic data**, set `SEED_DEMO=true` in `.env.local` before the first run.
On first boot ORVA creates the schema, the base catalogue seeds (categories, vendors, products) and —
when demo seeding is on — demo customers, orders, payments, reviews and a support conversation.
With `SEED_DEMO=false` you get the catalogue seeds only, and a clean slate for customers/orders.

> The first run also prints/writes a one-time admin setup token to `data/admin-setup-token.txt`
> (unless `ADMIN_SETUP_TOKEN` is set). Use it at `/admin/setup` to create the first super admin.

### Production build

```bash
npm run build
npm start          # serves the production build on PORT (default 3000)
npm run typecheck  # strict TypeScript check
```

---

## Demo accounts

When demo seeding is enabled (`SEED_DEMO=true` or unset outside production):

| Role     | Email                  | Password         | Notes                                  |
| -------- | ---------------------- | ---------------- | -------------------------------------- |
| Customer | `ama@example.com`      | `OrvaDemo123`    | Has order history                      |
| Customer | `kwame@example.com`    | `OrvaDemo123`    |                                        |
| Customer | `efua@example.com`     | `OrvaDemo123`    |                                        |
| Vendor   | `sankofa@example.com`  | `VendorDemo123`  | Approved vendor with products & orders |

These accounts exist **only** for local evaluation. Never enable demo seeding in production.

The first admin is **not** seeded — create it yourself through `/admin/setup` (see below). The automated
E2E test creates its own admin/product/vendor/customer/support records and a super admin through setup.

---

## Admin setup

1. Ensure the app is running and open <http://localhost:3000/admin>.
2. With no admins in the database you are redirected to **`/admin/setup`**.
3. Enter the one-time setup token:
   - the `ADMIN_SETUP_TOKEN` value from `.env.local` / your host's environment, **or**
   - the generated token in `data/admin-setup-token.txt` (written when no token is configured).
4. Choose the first administrator's name, email and a strong password.
5. That creates the only `super_admin` and signs you in. The setup token can no longer be used once an
   admin exists.

From there:

- **Admin → Team & roles** — add administrators and support staff.
- **Admin → My account & 2FA** — enable TOTP two-factor authentication (recommended for every admin,
  required in spirit for super admins).
- **Admin → Settings** — fill in real contact, social and policy details (they stay blank placeholders
  until you do).
- **Admin → Supabase Integration** — connect Supabase for Postgres, Storage and Realtime.

Details: [`docs/ADMIN_SETUP.md`](docs/ADMIN_SETUP.md).

---

## Payments in plain English

ORVA uses **Paystack Split Payments** with **vendor subaccounts** and **per-transaction dynamic splits**.

- **Subaccounts** — when an admin approves a vendor, ORVA creates (or reuses) a Paystack subaccount for
  that vendor's settlement bank account. The subaccount carries the vendor's settlement details only.
- **Commission** — the default commission rate is a setting (`Admin → Settings → Commission, delivery & tax`,
  default seeded value, editable 0–50%). Each vendor can have a per-vendor override. The rate is copied
  onto every order line at checkout, so later changes never rewrite history.
- **Dynamic split** — at payment initialisation the server computes, per vendor in the order, the
  vendor's share (line total − commission) and the ORVA share (commission + delivery + tax − Paystack
  fees policy as configured by Paystack's bearer rule). The split is sent to Paystack as a dynamic flat
  split with `bearer_type: "account"` so ORVA carries Paystack fees. Vendor shares go to the vendor's
  subaccount; the remainder stays with ORVA.
- **Truthful records** — `payments.split_applied` is set from what Paystack actually returned. A payment
  is only reported as split-applied when Paystack confirmed the split. If a split fails or is absent,
  the admin UI shows **"not applied"** and allocation rows stay pending/reviewable — ORVA never claims a
  split that did not happen.
- **Verification** — the browser callback page only *asks* the server to verify a reference. The server
  calls Paystack's verify endpoint, checks status, amount and currency, then settles the order inside a
  transaction (idempotent: replaying verify or the webhook never double-pays, double-decrements or
  double-counts). A success page can never mark an order paid.
- **Webhook** — `POST /api/payments/webhook` verifies `x-paystack-signature` = HMAC-SHA512 of the raw
  body with `PAYSTACK_SECRET_KEY`. Valid events are de-duplicated by event key, the transaction is
  re-verified with Paystack before acting, and every event (including invalid signatures) is logged.
- **Failed / abandoned** — failed outcomes mark the payment failed, release reserved stock and set the
  order to `payment_failed`; unpaid orders expire after `PAYMENT_HOLD_MINUTES` and release stock.
- **Refunds** — admins request refunds per order (full or partial, with reason and optional restock).
  Mock refunds settle locally; live refunds are sent to Paystack and stay `processing` until Paystack
  confirms, reconciled via **Reconcile** (also available from the Refunds page). Orders track
  `amount_refunded_minor` and move to `partially_refunded` / `refunded`.

### Mock mode

If `PAYSTACK_SECRET_KEY` is **not** set — and `ALLOW_MOCK_PAYMENTS` is not `"false"` — ORVA runs in a
clearly-labelled **local mock gateway** so the full flow is testable without keys:

- Checkout creates a mock payment served by `/checkout/mock`; you choose **Approve successful** or
  **Simulate failure**.
- Payments are stored with `provider = "mock"` / `mode = "mock"`, `split_applied = false`, and
  allocations are flagged `is_mock = true` with status `simulated`. The UI labels them
  "simulated — not applied".
- No real money moves. Subaccounts created in mock mode carry `ACCT_mock_…` codes and are flagged mock.

Set `ALLOW_MOCK_PAYMENTS=false` in production to make mock checkout impossible.

Live Paystack setup (keys, webhook URL, test cards, going live): [`docs/PAYSTACK.md`](docs/PAYSTACK.md).

---

## Supabase integration

ORVA integrates Supabase on three axes and can run without it for local evaluation:

| Layer         | With Supabase                                   | Without (local fallback)               |
| ------------- | ----------------------------------------------- | -------------------------------------- |
| **Database**  | Supabase PostgreSQL via `DATABASE_URL`          | PGlite embedded Postgres in `data/`    |
| **Storage**   | `orva-media` (public) + `orva-private` buckets  | Local disk under `data/uploads`, served through `/api/media/…` |
| **Realtime**  | Supabase Realtime broadcast channels            | In-process broadcast + client refreshes |

Two ways to configure it:

1. **Environment variables** (recommended for production) — `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`.
2. **Admin → Supabase Integration** (super admin only) — enter the same values in a protected form.
   Values are stored **server-side** in `data/runtime-config.json`, encrypted with AES-256-GCM using
   `APP_SECRET` (or a generated server-only secret), and are never written to browser storage, cookies
   or page source. Environment variables take precedence over runtime values.

Migrations live in [`supabase/migrations/`](supabase/migrations):

- `0001_init.sql` — full schema (tables, constraints, indexes, FKs).
- `0002_rls.sql` — row-level security: deny-by-default on every table, public read-only policies for
  published catalog rows only.
- `0003_storage.sql` — buckets, size/MIME limits and storage policies.

The admin page shows live checks, connection test, DB/storage/realtime status, bucket setup, errors,
setup instructions and credential entry. Full guide: [`docs/SUPABASE.md`](docs/SUPABASE.md).

---

## Architecture

```
Browser (storefront / vendor portal / admin panel)
   │  HTTPS, HttpOnly session cookies, same-origin CSRF checks
   ▼
Next.js 15 App Router (React 19, TypeScript)
   ├─ Server Components: storefront pages, SEO, admin/vendor shells
   ├─ Client Components: cart/checkout, portals, inbox, settings, integration UI
   └─ Route handlers /api/*  ──► domain services (lib/server/*)
                                     │
              ┌──────────────────────┼────────────────────────┐
              ▼                      ▼                        ▼
     Database adapter            Paystack API           Storage adapter
     pg Pool (Supabase)      init / verify /          Supabase Storage
     or PGlite (local)       refund / subaccount      or local disk
              │
              └─ Supabase Realtime broadcast (optional) ──► live UI refresh
```

- **`lib/server/db.ts`** — chooses `pg` (if `DATABASE_URL` exists, env or runtime) or PGlite; applies
  the idempotent schema; serialises PGlite access; exposes `db.query`, `db.tx`, `db.one`.
- **`lib/server/schema-sql.ts`** — single source of truth for DDL (mirrored into `0001_init.sql` by
  `scripts/export-schema.mjs`). Applies additively on boot and keeps `order_number_seq` ahead of
  existing `ORV-…` numbers (including seeded demo orders).
- **`lib/delivery.ts`** — per-region delivery surcharges (configurable in Admin → Settings) and
  business-day delivery estimates; shared by the storefront, checkout and server-side totals.
- **`lib/server/payments.ts` / `paystack.ts` / `vendor-accounts.ts`** — payment intent, dynamic split
  computation, verification, webhook processing, refunds/reconciliation, subaccount lifecycle.
- **`lib/server/orders.ts` / `order-stock.ts` / `cart.ts`** — pricing, stock reservation/release, order
  placement/history, transitions, guest access.
- **`lib/server/support.ts` / `assistant.ts`** — chat conversations, AI + rules assistant, handover,
  agent replies.
- **`lib/server/storage.ts` / `runtime-config.ts` / `crypto.ts`** — storage abstraction, encrypted runtime
  credentials, scrypt/AES/HMAC helpers.
- **`lib/server/auth.ts` / `tokens.ts` / `notify.ts`** — sessions, permissions, rate limiting, email
  verification/reset tokens, in-app + email/WhatsApp notifications, realtime broadcast.

---

## Project structure

```
app/
  (store)/            Storefront pages (home, shop, product, cart, checkout, account, content, policies)
  vendor/             Vendor landing, auth pages and dashboard
  admin/              Admin auth pages + (dash) guarded admin panel
  api/                Route handlers (auth, products, cart, orders, payments, chat, upload, vendor/*, admin/*)
  globals.css         Design system (CSS variables, components, responsive rules)
  layout.tsx          Fonts, providers, metadata
  sitemap.ts, robots.ts, not-found.tsx, error.tsx, loading.tsx
components/
  store/  portal/  vendor/  admin/  Providers.tsx  Icons.tsx
lib/
  server/             All server-only domain logic
  delivery.ts         Regional delivery surcharges + business-day delivery estimates (client-safe)
  shared.ts           Shared types, defaults, formatting, labels
  client.ts           Typed fetch + upload helpers for the browser
supabase/migrations/  0001_init.sql, 0002_rls.sql, 0003_storage.sql, 0004_service_role_grants.sql
scripts/              e2e.mjs, export-schema.mjs, generate-images.mjs, fetch-product-photos.mjs, db-check.mts
docs/                 Setup, operations and testing documentation
data/                 Local runtime data (gitignored): PGlite DB, uploads, runtime config, setup token
public/images/        Hero and category artwork; product photography in public/images/products/
```

---

## Scripts

| Command                 | Purpose                                                                 |
| ----------------------- | ----------------------------------------------------------------------- |
| `npm run dev`           | Development server on `http://localhost:3000`                           |
| `npm run build`         | Production build                                                        |
| `npm start`             | Start the production server                                             |
| `npm run typecheck`     | `tsc --noEmit` strict type check                                        |
| `npm run test:e2e`      | End-to-end API test against a running server (`scripts/e2e.mjs`)        |
| `node scripts/export-schema.mjs` | Regenerate `supabase/migrations/0001_init.sql` from `schema-sql.ts` |
| `node scripts/fetch-product-photos.mjs` | Rebuild the curated 1200×1200 product photography in `public/images/products/` (optional) |
| `node scripts/generate-images.mjs` | Regenerate the SVG category covers |

Running the E2E suite: start the server first, then `npm run test:e2e` (see [`docs/TESTING.md`](docs/TESTING.md)).

---

## Documentation

- [`docs/ENVIRONMENT.md`](docs/ENVIRONMENT.md) — every environment variable, defaults and precedence.
- [`docs/ADMIN_SETUP.md`](docs/ADMIN_SETUP.md) — first admin, roles, 2FA, team management, audit.
- [`docs/PAYSTACK.md`](docs/PAYSTACK.md) — subaccounts, dynamic splits, webhook, refunds, going live, testing.
- [`docs/SUPABASE.md`](docs/SUPABASE.md) — Postgres, Storage, Realtime, migrations, RLS, admin panel.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — production deployment checklist (VPS/Docker/Vercel-style notes).
- [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md) — backup and restore for database, uploads and secrets.
- [`docs/TESTING.md`](docs/TESTING.md) — how to run typecheck/build/E2E and what the E2E suite covers.
- [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md) — honest list of what is not done or not verified.
- [`docs/AUDIT_REPORT.md`](docs/AUDIT_REPORT.md) — ten-point audit: inspected, working, missing, implemented, repaired, DB, payments, auth, tests, manual configuration.
- [`docs/PRODUCT_IMAGE_CREDITS.md`](docs/PRODUCT_IMAGE_CREDITS.md) — Pexels photo IDs, photographers and licensing for seeded product photography.

---

## Security highlights

- **Passwords** — scrypt with per-password salts; timing-safe comparison; generic failure messages.
- **Sessions** — random 256-bit tokens; only SHA-256 hashes stored in the DB; HttpOnly, SameSite=Lax
  cookies (Secure when served over HTTPS); sessions revoked on password change, deactivation and reset.
- **Admins** — first-admin setup requires a one-time token and only works while zero admins exist;
  optional TOTP 2FA; 5 failed attempts lock an account for 15 minutes.
- **CSRF** — all mutating API routes require a same-origin `Origin` header when present; session cookies
  are SameSite.
- **Authorization** — every admin/vendor/customer endpoint re-checks the session and role server-side.
  Support staff are restricted to read-only views plus inbox actions, enforced in route handlers (not
  just hidden in the UI).
- **Uploads** — MIME + magic-number validation, size limits (images ≤ 5 MB, documents ≤ 10 MB), random
  filenames, no path traversal; vendor documents go to private storage and are served only through an
  admin-authorized route.
- **Payments** — server-side initialisation/verification, webhook signature checks over raw bytes,
  amount/currency checks, idempotent settlement, no reliance on client-reported success.
- **Secrets** — never sent to the browser; runtime Supabase credentials encrypted at rest; the
  service-role key is server-only and never logged or rendered.
- **Headers** — `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`,
  `poweredByHeader: false`.
- **Audit** — sensitive actions recorded with actor, action, entity, metadata, IP and timestamp.

---

## Known limitations

See [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md) for the full, current list. The headlines:

- This checkout was verified locally with **PGlite and mock payments** (typecheck, production
  build, E2E 104/104 on the production server). A hosted Supabase project was linked and checked
  with the keys supplied in `.env.local`: Auth health/settings/JWKS, Storage buckets, all five
  migrations, and server `service_role` REST reads passed (see `docs/SUPABASE.md`). The hosted
  tables are still empty because `.env.local` has no `DATABASE_URL`; add the database password to
  the session-pooler URL to make Supabase Postgres ORVA's primary database. Google sign-in is
  wired through Supabase Auth but the Google provider is not yet enabled in the Supabase project.
  No live Paystack, Resend, WhatsApp or AI credentials are configured; see `docs/PAYSTACK.md`
  and `docs/SUPABASE.md` for the verification checklists.
- Realtime browser subscriptions, self-service returns (RMA), coupons/gift cards and multi-currency
  are not implemented; see `docs/KNOWN_LIMITATIONS.md` for the full list.
- Public-site research of Jumia was used purely as a functional reference; no Jumia code, assets,
  branding or backend were copied, and ORVA's own identity and design system are unchanged.
- Contact, legal and social details are deliberately blank placeholders until configured in admin settings.
- Email (Resend) and WhatsApp (Meta) delivery require your own provider credentials; without them
  messages are recorded as skipped and reset/verify links are returned for development use only.
- The AI assistant requires an OpenAI-compatible API key for generative replies; otherwise a built-in
  rules assistant answers strictly from database figures.
- Seeded demo products use curated editorial photography downloaded from Pexels (free Pexels
  License) and stored locally in `public/images/products/` as optimized 1200×1200 JPEGs. They are
  generic illustrative product shots rather than photographs of the exact ORVA inventory; replace
  them with real product photos in Admin → Products before launch. Source credits are listed in
  [`docs/PRODUCT_IMAGE_CREDITS.md`](docs/PRODUCT_IMAGE_CREDITS.md).
