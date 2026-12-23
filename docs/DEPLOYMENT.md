# Production deployment

ORVA is a standard Next.js 15 (App Router) application with server-side route handlers.
It needs a long-running Node.js process (or a serverless platform that supports Next.js
route handlers), a persistent writable `data/` directory **or** Supabase for everything
stateful, and outbound HTTPS to Paystack (and Supabase, Resend, WhatsApp, AI if enabled).

---

## 1. What you need before going live

| Item | Notes |
| --- | --- |
| Node.js 20+ | Node 22 LTS recommended. |
| Supabase project | Postgres (`DATABASE_URL`), project URL, anon key, service-role key. Storage buckets + RLS migrations applied. See [`SUPABASE.md`](SUPABASE.md). |
| Paystack account | Live **secret key**, webhook configured, settlement bank account for ORVA. Vendors add their own settlement accounts. See [`PAYSTACK.md`](PAYSTACK.md). |
| Domain + HTTPS | `APP_URL=https://your-domain` (no trailing slash). TLS should terminate at the proxy/platform. |
| SMTP/email (recommended) | `RESEND_API_KEY` + verified `EMAIL_FROM` so verification/reset/password links actually reach users. Without it, links are only logged/returned in dev responses. |
| Scheduler (recommended) | Call `POST /api/cron/maintenance` every 5–15 minutes with `Authorization: Bearer $CRON_SECRET`. |
| Persistent storage for `data/` | Only needed if you use runtime-entered Supabase credentials (encrypted `runtime-config.json`) or local uploads. |

### Required environment for production

```env
APP_URL=https://your-domain
APP_SECRET=<48+ random bytes, hex>        # keep stable; changing it invalidates saved runtime credentials
DATABASE_URL=postgresql://...             # Supabase Postgres
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
PAYSTACK_SECRET_KEY=sk_live_...
ALLOW_MOCK_PAYMENTS=false
SEED_DEMO=false
CRON_SECRET=<random>
ADMIN_SETUP_TOKEN=<random>                # or read the generated token from data/admin-setup-token.txt
```

Generate secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Full list: [`ENVIRONMENT.md`](ENVIRONMENT.md).

> `ALLOW_MOCK_PAYMENTS=false` makes mock checkout impossible even if Paystack keys are missing.
> `SEED_DEMO=false` keeps demo orders, reviews and demo accounts out of production.

---

## 2. Build and start

```bash
npm ci
npm run typecheck
npm run build
npm start                # listens on $PORT (default 3000)
```

`next.config.mjs`:
- `distDir` is `.next` unless `NEXT_DIST_DIR` is set (useful for running a dev server alongside
  a production build).
- Sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and
  disables the `X-Powered-By` header.
- Marks `@electric-sql/pglite` and `pg` as server-external packages.

### Running as a service (VPS / VM)

Use any process manager (systemd, PM2, Docker). Example systemd unit outline:

```ini
[Service]
WorkingDirectory=/srv/orva
EnvironmentFile=/srv/orva/.env.production
ExecStart=/usr/bin/npm start
Restart=always
User=orva
```

Put Nginx/Caddy in front for TLS and proxy to `127.0.0.1:3000`. Pass `Host`,
`X-Forwarded-For` and `X-Forwarded-Proto`. Ensure `APP_URL` matches the public HTTPS origin —
it is used for CSRF origin checks, Paystack callback URLs and links in emails.

The service user must be able to write `data/` if you rely on runtime config or local uploads
(create it with owner `orva`, mode `700`).

### Serverless platforms (Vercel-style)

- Use **env vars** for all Supabase credentials — the local `data/` filesystem is read-only/ephemeral.
- Use Supabase Postgres, not PGlite. Use the **session/transaction pooler** connection string and
  set `DATABASE_POOL_MAX=3`–`5`.
- Use Supabase Storage for uploads (local fallback disk is ephemeral).
- `NEXT_PUBLIC_*` variables must be set at build time.
- Add a cron job (e.g. Vercel Cron) hitting `POST https://your-domain/api/cron/maintenance`.
- The runtime `data/` fallback is fine for a local demo only; do not run PGlite on serverless.

---

## 3. First-boot sequence

1. **Deploy** with the env vars above. On first request ORVA connects to Postgres, applies the
   idempotent schema (`SCHEMA_SQL`) and runs base seeds (categories, vendors, products).
2. **Apply RLS and Storage SQL** in the Supabase SQL Editor, in order:
   `supabase/migrations/0002_rls.sql`, then `0003_storage.sql` (the schema itself, `0001_init.sql`,
   is already applied by boot; running it again is harmless).
3. **Create the first admin** at `https://your-domain/admin` → redirected to `/admin/setup`.
   Enter the one-time `ADMIN_SETUP_TOKEN` and the super admin's details. The token stops working
   once an admin exists.
4. **Secure the account**: sign in, enable TOTP 2FA under **My account & 2FA**, then remove
   `ADMIN_SETUP_TOKEN` from the environment if you wish (it is unusable once an admin exists).
5. **Configure the store** in **Admin → Settings**:
   - Store name, contact email/phone/address, social links (blank placeholders stay visible as
     placeholders until filled), announcement bar.
   - Commerce: commission rate (default 12%, editable 0–50%), delivery fee, free-delivery threshold, tax
     rate, return window, low-stock threshold, delivery estimate (business days), pickup options,
     per-region delivery surcharges for all 16 Ghana regions.
   - Notification preferences (email/WhatsApp/in-app).
6. **Supabase Integration** page: verify health is `healthy` and configure buckets if missing.
7. **Paystack**: add live keys to the environment; set the webhook URL in the Paystack dashboard
   to `https://your-domain/api/payments/webhook`; confirm the success/callback flow with a small
   live test order (see [`PAYSTACK.md`](PAYSTACK.md)).
8. **Schedule maintenance**: `GET`/`POST https://your-domain/api/cron/maintenance` with
   `Authorization: Bearer $CRON_SECRET` every 5–15 minutes. It releases stock for unpaid orders
   past `PAYMENT_HOLD_MINUTES`.
9. **Review admin roles**: invite staff under **Team & roles** (`admin`, `support`), following
   least privilege (see [`ADMIN_SETUP.md`](ADMIN_SETUP.md)).

---

## 4. Going-live checklist

- [ ] `APP_URL` is the HTTPS origin and matches the domain users see.
- [ ] `APP_SECRET` is stable, backed up and not the local generated one.
- [ ] `DATABASE_URL` points to Supabase Postgres; the Supabase Integration page says
      *Supabase Postgres is the primary database*.
- [ ] `0002_rls.sql` applied and verified (anon key cannot read `orders`, `customers`, `payments`).
- [ ] Storage buckets exist; a test image upload appears in `orva-media` and a vendor document
      is private and downloadable only by an admin.
- [ ] `PAYSTACK_SECRET_KEY` is a live key; the webhook endpoint is registered in Paystack and
      receives signed events (`charge.success`).
- [ ] `ALLOW_MOCK_PAYMENTS=false` and `SEED_DEMO=false`.
- [ ] Demo accounts do not exist (or were never seeded).
- [ ] First super admin created via `/admin/setup`; TOTP enabled; extra staff created with the
      right roles.
- [ ] Contact/legal/policy details configured (no unintended lorem or bracketed placeholders).
- [ ] `RESEND_API_KEY` set and `EMAIL_FROM` is a verified sender.
- [ ] Cron job configured; response is `{ "ok": true, "expired": n, ... }`.
- [ ] A real end-to-end purchase with a live card/mobile-money channel succeeds: order becomes
      `paid`, webhook and verify are logged, vendor subaccount allocation reflects the configured
      commission, and a refund reconciles.
- [ ] Backups scheduled for Postgres and Storage (see [`BACKUP_RESTORE.md`](BACKUP_RESTORE.md)).
- [ ] Error/access logs are collected; `data/` is not web-accessible.

---

## 5. Operational notes

- **Health check**: `GET /robots.txt` or any storefront page returns 200 without a database
  dependency for static assets; `GET /api/admin/auth` returns JSON and initialises the DB, so
  it works as a readiness probe (`200` with `setupRequired: false` in production).
- **Scaling**: the app is stateless when Supabase Postgres + Storage are used. Local PGlite and
  local uploads are single-instance only. Rate limiting and sessions are stored in the database,
  so multiple instances share them.
- **Unpaid order expiry** runs opportunistically when dashboards/checkout load, in addition to
  the cron endpoint.
- **Logging**: errors from `/api/*` are logged by the route wrapper as `[orva:api] METHOD path failed: …`.
  Email/WhatsApp delivery attempts are recorded in the `notification_deliveries` table.
- **Changing `APP_SECRET`** invalidates admin-saved runtime Supabase credentials (env vars keep
  working). Re-enter them or set env vars.
- **Schema updates**: new columns are additive (`ADD COLUMN IF NOT EXISTS`) and applied on boot.
  After changing `lib/server/schema-sql.ts`, run `node scripts/export-schema.mjs` and commit the
  regenerated `supabase/migrations/0001_init.sql`.

---

## 6. Rollback

1. Deploy the previous build artifact (`npm ci && npm run build` from the prior commit).
2. Database migrations are additive; do not drop columns during a rollback. If a release added
   new tables/columns, leaving them in place is safe for the older code.
3. If a Paystack change caused issues, revert the env keys to the previous set; in-flight
   payments are verified against the same Paystack account they were initialised with.
4. Keep `data/` (if used) or the database backup taken before the release.
