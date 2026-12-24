# Testing

ORVA has three automated checks and a manual QA checklist:

| Check | Command | What it does |
| --- | --- | --- |
| Type check | `npm run typecheck` | `tsc --noEmit` over the whole project. |
| Production build | `npm run build` | Next.js production compile — catches server/client boundary and route issues. |
| End-to-end API suite | `npm run test:e2e` | `scripts/e2e.mjs` drives a **running** server over real HTTP with cookie-authenticated clients. |

There is no unit-test runner or browser-automation suite in this repository. `scripts/e2e.mjs`
uses only Node built-ins (`fetch`, `crypto`, `fs`) and needs no extra dependencies.

---

## 1. Running the E2E suite

### Prerequisites

1. A running ORVA server:
   - local dev: `npm run dev` (default `http://localhost:3000`), or
   - production build: `npm run build && npm start`.
2. `ALLOW_MOCK_PAYMENTS` not set to `"false"` and `PAYSTACK_SECRET_KEY` unset, so checkout uses
   the local mock gateway. (With live keys the suite cannot complete card payments and is not
   intended for production.)
3. The app can initialise its database (PGlite `data/pglite` or a **disposable** Postgres DB).
4. The first admin is either not yet created (then the script performs `/admin/setup` using the
   one-time setup token) or its credentials are available:
   - read from `data/e2e-state.json` (written automatically by the script after a successful
     setup/login), or
   - supplied via `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`.

The setup token is read from (in order): `ADMIN_SETUP_TOKEN` env var, `.env.local`, or
`data/admin-setup-token.txt`.

### Run

```bash
# server already running on http://localhost:3000
npm run test:e2e

# against another origin
E2E_BASE_URL=https://staging.example.com node scripts/e2e.mjs
```

The script prints one line per check (`✓` / `✗`), a summary, and the artifacts it created
(order, payment, vendor, products). Exit code is `0` only if every check passes.

Example summary line:

```
ORVA E2E complete: 104/104 checks passed, 0 failed
```

### Good to know

- **It mutates the database.** Each run creates uniquely named records (a super admin on first
  run, support staff, a vendor + documents, customer, products, orders, payments, refunds,
  support conversations, notifications). Point it at a local or staging database only.
- **Setup runs once.** On a fresh database the script completes `/admin/setup` with the setup
  token and creates `e2e-admin@orva.test` / `OrvaE2E!Admin2026`. The credentials are saved to
  `data/e2e-state.json` so reruns can sign in. Delete that file and use
  `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` if you rotate the admin, or delete the admin row to
  trigger setup again.
- **Live webhook check is skipped without keys.** The "valid HMAC but unsupported event" step
  only runs when `PAYSTACK_SECRET_KEY` is set; it signs a payload with HMAC-SHA512 and expects
  the event to be acknowledged and a duplicate to be ignored.
- **Support hours setting is temporarily changed and restored.** If the run crashes mid-way,
  re-save the value in Admin → Settings.
- **Streaming redirects:** `/admin` may answer `200` with a Next.js streaming redirect
  (`NEXT_REDIRECT` + `<meta http-equiv="refresh">`) when a loading boundary exists; the test
  accepts either a 3xx redirect or the streamed redirect, and asserts no admin content is rendered.
- **CSRF check:** a mutating admin request with `Origin: https://evil.example` must be rejected
  with `403` without disturbing the admin session.
- **Rate limiting:** failed-login checks accept `401` or `429` so repeated runs do not flake.

---

## 2. What the E2E suite covers

| Section | Checks |
| --- | --- |
| **Public site & SEO** | Home, shop, about, contact, support, track, vendors, vendor pages, four policies; unknown URL → 404; `sitemap.xml` and `robots.txt`; anonymous `/admin` → login/setup redirect with no admin content. |
| **Admin auth & security** | First-run setup with wrong token (403) then valid token (201, `super_admin`); session recognition; bad login rejected; foreign-Origin mutation rejected (403) and session survives. |
| **Catalog** | Categories endpoint; public product search. |
| **Admin products** | Create a published ORVA-owned product (with brand/specs fields optional); public visibility by slug; invalid input rejected (400). |
| **Vendor lifecycle** | Apply (verification link issued) → pending vendor dashboard locked (403) → admin approves (mock subaccount `ACCT_mock_…`, `isMock=true`) → private PDF upload → fake PDF rejected by magic-byte check → anonymous download denied, admin download returns the PDF → vendor creates product (pending) → hidden publicly (404) → admin approves → public → vendor notification. |
| **Customer & mock payments** | Register; add to bag; place order (pending, stock reserved); order not paid before settlement; mock success settles; replay is idempotent (single successful payment, no double stock decrement); allocations are `simulated`/`is_mock`, `splitApplied=false`; failure releases stock and sets `payment_failed`; **a second paid order containing an independent vendor's product with an `Ashanti` address is charged standard delivery + the configured Ashanti regional surcharge** (total checked server-side); order lookup by number + email works, wrong email 404. |
| **Fulfilment & refunds** | Admin transitions processing → shipped → delivered → completed with history; vendor dashboard shows the paid vendor order + positive earnings; partial refund settles in mock mode; refund ledger + reconcile; support role blocked from refunds. |
| **Riders, deliveries, settlements & reports** | A paid order automatically gets an unassigned delivery record on the admin logistics board; admin adds an active rider and assigns them; rider portal login + scoped delivery list (anonymous → 401); rider moves `picked_up → in_transit → delivered`; admin order detail and the customer order detail expose the delivery status and timeline events; vendor settlement requested → approved → marked paid with payout reference; admin settlement notification links to `/admin/settlements`; `/api/admin/reports` aggregates paid sales, daily series, products, vendors, payments, refunds, deliveries and stock (anonymous → 401); `/api/auth/google` redirects safely or explains misconfiguration. |
| **Payments ledger & webhooks** | Ledger lists the payment with `provider=mock`, `splitApplied=false`, allocations; invalid HMAC → 401 and logged as `invalid_signature`; missing signature → 401; (when `PAYSTACK_SECRET_KEY` is set) valid-signature unsupported event acknowledged and duplicate ignored; verify endpoint cannot flip a failed mock payment. |
| **Support** | Chat start with assistant reply; handover to human; customer message stays queued; admin inbox shows transcript + context; agent reply visible to customer; resolve; contact form creates a human conversation, resolves/reopens. |
| **Notifications** | Customer receives order/payment notifications; mark-all-read clears unread count. |
| **Admin dashboards & views** | Overview KPIs/series/recent orders; orders, products, vendors, customers, refunds, support, settings, audit, staff, account endpoints; order detail shape (`order` with `items`, `payments`, `refunds`, `history`, `fulfilments`, `delivery` + `delivery.events`, `deliveryAddress`; plus top-level `allocations` and `webhooks`, both derived from real payment/commission/webhook rows); vendor detail with documents + subaccount. |
| **Settings** | Save site setting and read back; invalid commission rate (99) rejected and not persisted; restore original. |
| **Supabase integration API** | Status reports health/checks/database/config without secrets; test action; invalid URL and malformed anon key rejected; unreachable DB URL rejected before saving; bucket creation refused when storage is unconfigured. |
| **Team, roles & 2FA** | Super admin creates support staff; support signs in; support reads inbox; support gets 403 on refunds, settings, products, staff list, Supabase, flags, order status; support can reply/resolve; TOTP setup/enable; login without code → 428, wrong code rejected, correct code works; disable with password + code; profile rename; self-deactivation refused; deactivate revokes session and blocks login, reactivate restores; password reset invalidates old password; unknown staff id → 404. |
| **Audit trail** | Sensitive actions recorded (`admin.setup_completed`, `admin.login`, `vendor.status_changed`, `product.created`, `refund.processed_mock`); filter query; support blocked from audit log (403). |

### Not covered by the automated suite

- Browser rendering, layout/visual regressions, responsive breakpoints, keyboard focus visuals.
- The Jumia-inspired storefront upgrades beyond HTTP-level checks: PDP gallery zoom/lightbox/
  swipe, variant availability disabling + compare table, delivery estimator UI, tabs,
  inline review form, share button, related products carousel, checkout region surcharge
  display, spec editor rows. Verify these manually (checklist below).
- Live Paystack flows (card/mobile-money, real split settlement, webhook delivery from
  Paystack, live refunds). Use Paystack test keys + a webhook tunnel and follow
  [`PAYSTACK.md`](PAYSTACK.md).
- Real Supabase Postgres, Storage, RLS and Realtime. Follow the checklist in
  [`SUPABASE.md`](SUPABASE.md).
- Email/WhatsApp/AI provider responses.
- Load, concurrency and security penetration testing.

---

## 3. Manual QA checklist (new shopping experience)

Run the server with `SEED_DEMO=true` on a fresh database and walk through:

**Storefront**
- [ ] Home renders featured/new/best-seller/offers sections from real data.
- [ ] `/shop` filters: category, price, availability (`In stock`), rating (`4★ & up`, …), seller
      (`Independent sellers only`), sale, sort and pagination — each updates the chip row and
      can be shared via URL.
- [ ] Product cards show the variant hint ("Choose options" / "N options") only for products with
      active variants, and the rating count only when reviews exist.
- [ ] Product page with variants: option buttons update price/SKU/stock; unavailable combinations
      are disabled; the compare table highlights the selected combination; adding to bag uses the
      variant's price and stock.
- [ ] Product page without variants: add to bag, buy now and wishlist work (wishlist prompts
      sign-in).
- [ ] Gallery: main image zoom on hover (desktop), arrow buttons, counter, thumbnail switch,
      swipe on touch, click to open fullscreen lightbox, Esc/close and keyboard arrows.
- [ ] Price block shows range or price, compare-at strikethrough and discount badge.
- [ ] Delivery estimator: pick each region, confirm the surcharge and business-day window update;
      `Greater Accra` shows no surcharge; free delivery over threshold waives only the standard fee.
- [ ] Tabs switch between Description, Specifications (brand + spec rows), Reviews (rating bars,
      verified reviews, vendor replies, sign-in/eligibility-aware review form) and Delivery &
      returns.
- [ ] Share copies the product URL or opens the native share sheet (depending on browser).
- [ ] Related products show sensible items (same category → same vendor → popular).
- [ ] Footer, header, cart drawer and floating chat button behave as before; branding unchanged.

**Cart & checkout**
- [ ] Cart page shows delivery note (standard fee assumes Greater Accra; regional surcharge at
      checkout) and totals match the server.
- [ ] Checkout shows the regional surcharge and estimated delivery window for the selected
      region; changing region updates totals live and the server charges the same amount.
- [ ] Placing an order reserves stock; abandoning it releases stock after the hold window/cron.
- [ ] Mock payment success/failure flows and the success page (which never marks paid itself).

**Vendor portal**
- [ ] Product editor: brand field and specification rows (add/remove, blank rows ignored on
      save) round-trip through create/edit; existing products without specs still edit cleanly.
- [ ] Variants editor still works alongside specs; price/stock validation unchanged.

**Admin**
- [ ] Product editor is unchanged apart from brand/spec rows; approvals/flags still work.
- [ ] Settings → Commerce → Regional delivery surcharges: expand, edit, save, reload — values
      persist for all 16 regions and invalid values are rejected.
- [ ] Order totals in admin match storefront/checkout (subtotal, delivery fee, surcharge, tax,
      total) and the order detail shows the correct delivery address/region.

---

## 4. Last verified local run

Environment: Windows, Node 24, local PGlite database, `ALLOW_MOCK_PAYMENTS=true`, `SEED_DEMO=true`,
Supabase URL + publishable/secret keys present in `.env.local` (hosted Supabase checked
separately; no `DATABASE_URL` yet), no live Paystack/Resend/WhatsApp/AI credentials (valid-signature
webhook check skipped as documented).

- `npx tsc --noEmit` — passed.
- `npm run build` — passed (`Compiled successfully in 2.2min`, 29 static pages generated); production
  server started with `next start` on a fresh, demo-seeded PGlite database.
- Product catalogue: `/api/products?limit=60` → 30 products, 30 `.jpg` primary images; detail API
  returns 2 images; all 60 files in `public/images/products/` served HTTP 200 `image/jpeg`.
- `node scripts/e2e.mjs` against the **production build** — **104/104 checks passed, 0 failed**,
  including a full first-run `/admin/setup` with the one-time token, all original storefront/admin/
  vendor/security checks, plus the new riders/deliveries/settlements/reports/Google-redirect checks.
- The original local database was restored after the fresh-database run.

<!-- E2E-RESULT -->
**Latest verified production-build run (run id `my0y04xx`, fresh seeded PGlite database, 30-product catalogue with 60 local photos):**

```
ORVA E2E complete: 104/104 checks passed, 0 failed
All checks passed.
Artifacts created during this run:
  order ORV-1021 · payment ORV-ORV1021-p6xyy3 · vendor ven_p6EYnGfziJ5M
  admin product prd_MhMnKLZJV3aC · vendor product prd_cdwoyyCSNxoh
```

The new rows in that run covered: automatic delivery record creation on payment, admin rider
creation and assignment, rider portal sign-in + scoped delivery list, `picked_up → in_transit →
delivered` rider transitions reflected on the admin board, admin order detail and customer order
detail, settlement request → approval → `mark_paid` with payout reference, the admin settlement
notification linking to `/admin/settlements`, `/api/admin/reports?range=30|all` aggregation and
anonymous `401`, and `/api/auth/google` redirecting safely (the hosted Supabase project has no
Google provider enabled yet, so it redirected to `/login?oauth_error=…`).

An earlier run of the same suite against the existing local database failed 72 checks only because
its admin password was unknown (the pre-existing local super admin is `admin@orva.local`); these
runs used a fresh PGlite database and the fresh database was verified to seed all 30 products,
61 `product_images` rows (60 seeded JPEGs + 1 earlier uploaded image), 0 duplicate slugs and the
`catalog_photos_v2` / `catalog_expansion_v1` / `bootstrap` settings markers. The original local
database was restored afterwards.

Highlights from that run: setup on a fresh database (wrong token 403 → valid token 201),
admin CSRF rejection with a foreign `Origin`, vendor approval → mock subaccount →
private document → product moderation → public, first order placed without being marked paid,
mock success + idempotent replay, allocations marked simulated with `splitApplied=false`,
failed payment releasing stock, a second paid vendor order to `Ashanti` totalling
`18000 + 2500 + 1000 = 21500` minor (regional surcharge applied) with vendor earnings
`15840` minor (12% commission), four-step fulfilment history, partial refund + reconcile,
payment ledger + webhook signature rejection, support chat/handover, KPI dashboards,
regional-surcharge settings validation, Supabase integration validation, team roles +
TOTP 2FA flow, and audit trail checks.

Also checked manually against the production build (HTTP probes): `/api/admin/auth` reports
`setupRequired:true` on a fresh database; `/`, `/shop?stock=1&rating=4&seller=vendor`,
`/product/cedar-amber-candle`, `/cart`, `/checkout` all render 200. During the preceding dev and
production runs a smoke script verified the new surface: product list/detail APIs expose
`variantCount`, `brand` and `specifications`; a product created with `brand` + specification rows
round-trips through `GET /api/admin/products/:id` and appears on the public product page; PUT
`/api/admin/settings` saves all 16 regional surcharges and rejects negative values; admin
payments/refunds/overview APIs and admin pages return 200 for an authenticated admin; vendor
login + product editor shell work.

**Fixes made while verifying:** the admin order-detail, payments-ledger and refunds-ledger routes
were updated to match the real schema (`payment_allocations` with `beneficiary_type`/`basis`/`status`,
`commission_records` for commission, `refunds.paystack_response`, nullable `orders.customer_id`,
`webhook_events` payload-derived order links); `/api/admin/payments` no longer joins non-existent
`p.customer_id`; `order_number_seq` is advanced past seeded `ORV-1001…` numbers on boot and after
demo seeding; `/sitemap.xml` no longer queries non-existent `deleted_at` columns, so product,
vendor and category URLs are actually listed. The suite passed 98/98 after these fixes.
