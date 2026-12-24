# Environment variables

Copy `.env.example` to `.env.local` for local development, or set these in your hosting
provider for production. **Never commit real credentials.** Everything except the two
`NEXT_PUBLIC_*` Supabase browser values and `SUPABASE_ANON_KEY` is server-only.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `APP_URL` | Production: yes | `http://localhost:3000` | Public base URL. Used for Paystack callback URLs, links in emails and notifications, SEO metadata, and as an allowed CSRF origin. |
| `APP_SECRET` | Production: yes | generated into `data/.app-secret` (local only) | Long random string (48+ bytes). Encrypts admin-saved runtime Supabase credentials (AES-256-GCM) and derives server signing material. **Changing it invalidates saved runtime credentials** (env vars keep working). |
| `DATABASE_URL` | Production: recommended (Supabase Postgres) | unset → embedded PGlite in `data/pglite` | PostgreSQL connection string. Use Supabase's session pooler or direct connection string. |
| `DATABASE_POOL_MAX` | No | `10` | Max `pg` pool connections. Keep small on serverless/pooled connections. |
| `SEED_DEMO` | No | unset → demo data outside `NODE_ENV=production`, none in production | `true` adds demo customers, orders, payments, reviews and a support conversation. `false` keeps only the base catalogue seeds (categories, vendors, products). Never enable in production. |
| `ADMIN_SETUP_TOKEN` | No | generated → `data/admin-setup-token.txt` | One-time token required at `/admin/setup` to create the first super admin. Only usable while zero admins exist. |
| `ALLOW_MOCK_PAYMENTS` | No | `true` when not `"false"` | Local mock gateway used **only when `PAYSTACK_SECRET_KEY` is unset**. Set `ALLOW_MOCK_PAYMENTS=false` in production to forbid mock payments entirely. |
| `PAYSTACK_SECRET_KEY` | Production: yes | unset (mock mode) | Paystack secret key (`sk_live_…` / `sk_test_…`). Server-only. Enables live/test Paystack checkout, subaccounts, refunds and webhook signature validation. |
| `PAYSTACK_PUBLIC_KEY` | No | unset | Shown in admin integration status as configured/not configured; checkout uses Paystack-hosted redirect so no public key is embedded in pages. |
| `PAYSTACK_CHANNELS` | No | Paystack default | Comma-separated channels passed to Paystack `transaction/initialize` (e.g. `card,mobile_money,bank`). Leave empty for Paystack defaults. |
| `PAYMENT_HOLD_MINUTES` | No | `30` | Minutes an unpaid order holds reserved stock before maintenance releases it. |
| `CRON_SECRET` | Production: recommended | unset | If set, `GET`/`POST /api/cron/maintenance` requires `Authorization: Bearer <CRON_SECRET>`; when unset the endpoint is open (local only). Schedule it every 5-15 minutes. |
| `NEXT_PUBLIC_SUPABASE_URL` | Production (Supabase): yes | unset | Supabase project URL, e.g. `https://<ref>.supabase.co`. Also accepts `SUPABASE_URL`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Production (Supabase): recommended | unset | Supabase public anon/publishable key used for browser Realtime subscriptions and Google sign-in. Also accepts `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_ANON_KEY` and `SUPABASE_PUBLISHABLE_KEY`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Production (Supabase): recommended | unset | Supabase server-only key (legacy `service_role` JWT or new `sb_secret_…`). Used for Storage uploads/signing, private documents and Realtime broadcast. Also accepts `SUPABASE_SECRET_KEY`. Bypasses RLS — never expose to browsers. |
| `SUPABASE_JWKS_URL` | No | unset | Optional Supabase Auth JWKS URL, e.g. `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`. |
| `SUPABASE_MEDIA_BUCKET` | No | `orva-media` | Public media bucket name. |
| `SUPABASE_PRIVATE_BUCKET` | No | `orva-private` | Private vendor-documents bucket name. |
| `SUPABASE_DB_URL` | No | unset | Alternate name for `DATABASE_URL`. |
| `RESEND_API_KEY` | No | unset | Resend API key for transactional email. Without it, emails are logged as skipped and verification/reset links are returned for development use only. |
| `EMAIL_FROM` | No | `ORVA <onboarding@resend.dev>` | Sender identity for Resend. Must be a verified sender/domain for real delivery. |
| `WHATSAPP_ACCESS_TOKEN` | No | unset | Meta WhatsApp Cloud API permanent access token. Also accepts `WHATSAPP_TOKEN`. |
| `WHATSAPP_PHONE_NUMBER_ID` | No | unset | Meta WhatsApp Cloud API phone number id. |
| `WHATSAPP_API_VERSION` | No | `v21.0` | Meta Graph API version. |
| `AI_API_KEY` | No | unset | OpenAI-compatible Chat Completions API key for the support assistant. Without it the built-in rules assistant answers from verified database records. |
| `AI_BASE_URL` | No | `https://api.openai.com/v1` | Base URL of the OpenAI-compatible endpoint. |
| `AI_MODEL` | No | `gpt-4o-mini` | Model name for the assistant. |

## Precedence

1. **Database URL**: `DATABASE_URL` env → runtime value saved in Admin → Supabase Integration →
   `SUPABASE_DB_URL` env → local PGlite.
2. **Supabase URL / anon / service key**: environment variables → runtime values saved in admin
   (`data/runtime-config.json`, encrypted). The admin UI shows which source is active for each value.

## E2E-only variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `E2E_BASE_URL` | `http://localhost:3000` | Target server for `npm run test:e2e`. |
| `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` | saved in `data/e2e-state.json` or `e2e-admin@orva.test` / `OrvaE2E!Admin2026` | Existing super admin used when setup has already been completed. |
| `ADMIN_SETUP_TOKEN` | from env / `.env.local` / `data/admin-setup-token.txt` | Used once if no admin exists yet. |

## Notes

- `NEXT_PUBLIC_*` values are inlined at build time by Next.js. Changing them requires a rebuild.
  Values entered through the admin UI are read at runtime and work without a rebuild.
- The admin UI never displays secret values; it only shows masked hints (first/last characters and length).
- Keep `data/` (PGlite database, uploads, runtime config, app secret, setup token, E2E state) out of
  version control — it is in `.gitignore`.
