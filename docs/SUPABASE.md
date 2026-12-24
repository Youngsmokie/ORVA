# Supabase integration (Postgres, Storage, Realtime)

ORVA uses Supabase as its production backbone on three layers, and falls back to local
equivalents so a fresh clone runs with zero external services:

| Layer         | With Supabase                                          | Local fallback                                      |
| ------------- | ------------------------------------------------------ | --------------------------------------------------- |
| **Database**  | Supabase PostgreSQL via `DATABASE_URL`                 | Embedded PGlite (`data/pglite`)                     |
| **Storage**   | `orva-media` (public) + `orva-private` (private)       | Local disk (`data/uploads`) served by `/api/media/…` |
| **Realtime**  | Supabase Realtime broadcast channels                   | In-process broadcast + client refresh fallback      |

The application connects to Postgres from the server only (`pg` pool), with its own session
auth. It does **not** use Supabase Auth for customer/vendor/admin login, and no browser ever
receives the service-role key.

---

## 1. Create the Supabase project

1. Create a project at <https://supabase.com> and wait for the database to finish provisioning.
2. Open **Project Settings → API** (or **Connect**) and copy:
   - **Project URL** — `https://<ref>.supabase.co`
   - **anon / publishable key** — public, used for Realtime in the browser
   - **service_role / secret key** — **server-only**, used for Storage uploads and Realtime broadcast
3. Open **Project Settings → Database → Connection string** and copy a Postgres URI. Either the
   **session pooler** (recommended for serverless hosts) or the direct connection works. Keep
   `?sslmode=require` if Supabase adds it.

> Use the connection string with the database password. URL-encode special characters in the
> password. If your network is IPv6-only, use the pooler host (`aws-0-<region>.pooler.supabase.com`).

---

## 2. Configure ORVA

### Option A — environment variables (recommended for production)

```env
DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
```

Aliases accepted: `SUPABASE_DB_URL` for the database, `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
`SUPABASE_PUBLISHABLE_KEY`/`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the public key, and
`SUPABASE_SECRET_KEY` for the server-only secret key. Optional: `SUPABASE_MEDIA_BUCKET` (default
`orva-media`), `SUPABASE_PRIVATE_BUCKET` (default `orva-private`), `SUPABASE_JWKS_URL`,
`DATABASE_POOL_MAX` (default `10`).

> The Supabase URL/publishable/secret keys alone enable Storage, Auth and Realtime, but ORVA's
> SQL data still uses embedded PGlite until `DATABASE_URL` (or `SUPABASE_DB_URL`) is set.

`NEXT_PUBLIC_*` values are inlined at build time — rebuild after changing them.

### Option B — Admin → Supabase Integration

Sign in at `/admin/integrations/supabase` as a **super admin**. The page shows live health
checks, current configuration sources, setup instructions, and masked hints of saved keys.

- Enter Project URL, anon key, service-role key and/or the Postgres URL.
- The database URL is **connection-tested before saving**; a bad URL or password is rejected
  and nothing is changed, so a typo cannot take the live site down.
- Keys are validated for shape and role (an anon key in the service-role field is rejected,
  and vice versa).
- Saved values are written to `data/runtime-config.json`, encrypted with AES-256-GCM using
  `APP_SECRET` (or a generated server-only secret in `data/.app-secret`), with file mode `0600`.
  They are never written to cookies, `localStorage` or page source.
- **Environment variables take precedence** over saved runtime values. When an env value
  shadows a saved one, the UI says so.

Actions on the page:

| Button | What it does |
| --- | --- |
| **Test connection** | Re-runs every check (database, credentials, Storage, Realtime) and returns the report. |
| **Save** | Validates, encrypts and stores runtime credentials; switches the DB pool to the new URL and ensures the schema. |
| **Create buckets** | Calls the Storage admin API to create/update `orva-media` and `orva-private` with the right limits. |
| **Clear saved credentials** | Removes the encrypted runtime config; env vars (if set) stay in effect. |

Health states: `healthy`, `degraded` (e.g. bucket missing), `unconfigured`, `error` (database
unreachable). The **errors** list explains anything that failed.

---

## 3. Apply the database schema and migrations

Files in `supabase/migrations/`:

| File | Purpose |
| --- | --- |
| `0001_init.sql` | Full schema: tables, constraints, foreign keys, indexes. Generated from `lib/server/schema-sql.ts` by `node scripts/export-schema.mjs` — never hand-edit it. |
| `0002_rls.sql` | Row Level Security: deny-by-default on every public table, read-only policies for published catalogue rows. |
| `0003_storage.sql` | Storage buckets, size/MIME limits and Storage policies. |

### Automatic schema bootstrapping

On first connection ORVA applies `SCHEMA_SQL` (all `CREATE TABLE IF NOT EXISTS` and additive
`ALTER TABLE … ADD COLUMN IF NOT EXISTS` statements) and runs base seeds under a Postgres
advisory lock. This is what makes upgrades backwards-compatible: new columns such as
`products.brand` and `products.specifications` (used on product pages and in the vendor/admin
product editor) are added to existing databases on boot.

### Apply the SQL files manually

In the Supabase SQL Editor, run the files in order (`0001`, `0002`, `0003`, `0004`) or use the CLI:

```bash
supabase db push          # or: psql "$DATABASE_URL" -f supabase/migrations/0001_init.sql
```

`0002` and `0003` are idempotent (policies are dropped and recreated; buckets are upserted).
The automatic bootstrap does **not** apply RLS or Storage SQL — run those two files once per
project, and again whenever they change.

### When to regenerate `0001_init.sql`

Whenever `lib/server/schema-sql.ts` changes:

```bash
node scripts/export-schema.mjs
```

Commit the regenerated file together with the schema change.

---

## 4. Row Level Security model

ORVA's own auth uses opaque session cookies and server-side Postgres access; Supabase's
`anon` / `authenticated` JWT roles are never used for writes.

- RLS is **enabled** on every public table (33 tables) with no permissive policy by default →
  anon/authenticated get nothing.
- A small set of `SELECT`-only policies for `anon, authenticated` expose the public storefront
  catalogue: active categories, published + approved products (and their images/variants),
  published reviews, and approved vendor storefront fields. Helper functions
  (`orva_vendor_is_approved`, `orva_product_is_public`, …) are `SECURITY DEFINER` so policies
  can check visibility without granting `SELECT` on private tables.
- **No** `INSERT`, `UPDATE` or `DELETE` policies exist for `anon` or `authenticated`.
- Orders, payments, customers, vendors' private fields, support conversations, admins, audit
  logs, sessions, runtime settings and vendor documents are never readable by browser roles.
- The server connects as the database owner / pooler role, which bypasses RLS.
- The tables are also protected by the app's own authorization checks on every endpoint.

> Note: tables are created by the `postgres` role; if your `DATABASE_URL` uses a restricted
> role that does not bypass RLS, grant it ownership/`BYPASSRLS` or use the pooler `postgres`
> user. RLS is `ENABLE`d, not `FORCE`d.

---

## 5. Storage

| Bucket | Visibility | Limit | MIME types | Contents |
| --- | --- | --- | --- | --- |
| `orva-media` | public | 5 MB | jpeg, png, webp, gif, avif | Product images, category art, vendor logos |
| `orva-private` | private | 10 MB | images + PDF | Vendor verification/compliance documents |

- Uploads go through `POST /api/upload` on the server, which validates MIME **and magic
  numbers**, enforces the size limit, and generates a random object path.
- Public media is uploaded with the server-only service-role key and returned as a public URL.
- Vendor documents are stored privately and only served through the admin-authorized route
  `GET /api/admin/vendors/:id/documents/:docId` (streamed by the server; the bucket has no
  anon/authenticated policies).
- Without Supabase Storage configured, files go to `data/uploads` and public media is served
  by `/api/media/[...path]`, which blocks private documents and path traversal.
- `0003_storage.sql` also drops a few commonly generated permissive policies on
  `storage.objects` and enables RLS on it.

If you change bucket names via env, update the SQL/policies to match.

---

## 6. Realtime

- When the URL + anon key are configured, the server's `notify` layer sends event payloads
  (`orders`, `support`, per-recipient notification topics) to Supabase Realtime's broadcast
  endpoint (`/realtime/v1/api/broadcast`) using the **server-only** service-role key. Failures
  are swallowed — Realtime is non-critical.
- The browser **never** receives the service-role key. The admin Supabase status response tells
  an admin whether the server broadcast check succeeded and reports the public
  `realtime.browser` config (URL + anon key, topic prefix `orva`) when both are configured.
- Portal pages currently get live updates by reading from the database on refresh/polling and
  on demand; Realtime broadcast is the push channel for clients that subscribe with the public
  anon key. If Realtime is not configured or the broadcast fails, the app works unchanged.
- Realtime broadcast is for UI freshness only — it is not an authorization boundary. Every
  data read still goes through authenticated API routes backed by the database.

---

## 7. Verification checklist after connecting Supabase

1. Open **Admin → Supabase Integration** and confirm:
   - `Database connection`: green, says *Supabase Postgres is the primary database*.
   - `Supabase project URL + API keys`: green.
   - `Supabase Storage`: green with both buckets listed (run `0003_storage.sql` or **Create
     buckets** if not).
   - `Supabase Realtime`: green when the broadcast endpoint accepted the health ping. If it
     reports failed, note the message — Realtime is optional and the app keeps working without
     browser push (portal pages refresh from the database).
2. Run `0002_rls.sql` in the SQL Editor. Then, with the anon key, try
   `GET https://<ref>.supabase.co/rest/v1/orders?select=*` — expect `[]` or a permission error,
   never rows. The same for `customers`, `payments`, `admins`.
3. Confirm `GET /rest/v1/products?select=id,name` with the anon key returns only published,
   approved products in active categories.
4. Upload a product image as a vendor/admin → object appears in `orva-media`; upload a vendor
   document → object appears in `orva-private` and cannot be fetched with the anon key.
5. Place a mock-free test order in a staging environment with Paystack test keys and confirm
   the order, items and payment rows appear in the Supabase tables.
6. Verify no secret leaks: view page source and browser network responses for the admin
   Supabase page — the service-role key must never appear (only masked hints such as
   `eyJhbG…abcd (219 chars)`).

---

## 8. Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| `self-signed certificate` / SSL errors | Keep `?sslmode=require` in `DATABASE_URL`; the pooler uses a certificate chain Node trusts. |
| `Tenant or user not found` | Wrong pooler region or username — copy the connection string from the Supabase dashboard again (`postgres.<ref>`). |
| `too many connections` | Lower `DATABASE_POOL_MAX` (e.g. `3`–`5`) on serverless hosts or use the transaction/session pooler port. |
| `Database connection` check red after saving | The app still holds the old pool; save again or restart. The save action already calls `resetDb()`. |
| Storage check says buckets missing | Run `0003_storage.sql` or press **Create buckets**; confirm `SUPABASE_SERVICE_ROLE_KEY` is the service-role key, not anon. |
| Saved values seem ignored | Environment variables override runtime values — remove the conflicting env var or change it at the host. |
| `APP_SECRET` changed → saved runtime credentials invalid | Re-enter them, or set them as env vars. Keep `APP_SECRET` stable and backed up. |
| `0003_storage.sql` policy drop fails | Older Supabase projects may restrict `storage.objects` DDL to the dashboard; create buckets in the UI and policies in **Storage → Policies** instead. |

---

## 9. Backups and migration of data

See [`BACKUP_RESTORE.md`](BACKUP_RESTORE.md). For Supabase, use the dashboard's database
backups or `pg_dump` with the session pooler connection string, and download Storage objects
separately (Storage is not included in database backups).
