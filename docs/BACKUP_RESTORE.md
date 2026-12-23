# Backup & restore

ORVA's durable state lives in four places. Back up all of them that you use.

| State | Production (Supabase) | Local / evaluation | Contains |
| --- | --- | --- | --- |
| **Database** | Supabase Postgres (`DATABASE_URL`) | PGlite directory `data/pglite/` | Orders, payments, allocations, commissions, refunds, products, vendors, customers, admins, sessions, settings, audit log |
| **Media & documents** | Supabase Storage buckets `orva-media`, `orva-private` | `data/uploads/` | Product/category/vendor images; private vendor compliance documents |
| **Server secrets / runtime config** | Env vars in your host + optional `data/runtime-config.json` | `data/runtime-config.json`, `data/.app-secret` | Encrypted Supabase runtime credentials; `APP_SECRET`; setup token |
| **External provider state** | Paystack dashboard, Resend, WhatsApp, AI | — | Vendor subaccount codes, transactions, webhook deliveries, email logs |

> **Not backed up by the database dump:** Storage objects, environment variables, and
> Paystack's side of subaccounts/transactions. See each section below.

---

## 1. Postgres (Supabase)

### Option A — Supabase managed backups (simplest)

Supabase projects on paid plans include daily backups (and point-in-time recovery on some
plans). Check **Project Settings → Database → Backups** and confirm the retention meets your
policy. For a free project, schedule your own `pg_dump` (Option B).

### Option B — Scheduled `pg_dump`

Use the **session pooler** (or direct) connection string. Store dumps on encrypted off-site
storage, not on the app server.

```bash
# Linux/macOS
mkdir -p backups
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges \
  --file="backups/orva-$(date +%Y%m%d-%H%M%S).dump"
```

```powershell
# Windows PowerShell
New-Item -ItemType Directory -Force backups | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
pg_dump $env:DATABASE_URL --format=custom --no-owner --no-privileges --file="backups/orva-$stamp.dump"
```

Suggested schedule: daily full dump, kept 14–30 days; weekly kept 3 months; take an extra dump
immediately before every schema-affecting deploy or bulk data operation. `pg_dump` does not
need to stop the app.

### Restore Postgres

1. **Put the store in maintenance** (point the domain at a holding page, or stop the app nodes)
   so no writes happen during the restore.
2. Create a clean database or schema target. Restoring over an existing database:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-privileges --dbname "$DATABASE_URL" backups/orva-YYYYMMDD-HHMMSS.dump
   ```
   Into a brand-new database, omit `--clean`:
   ```bash
   pg_restore --no-owner --no-privileges --dbname "$NEW_DATABASE_URL" backups/orva-YYYYMMDD-HHMMSS.dump
   ```
3. Start ORVA pointing at the restored database. On boot it checks the schema (idempotent
   `CREATE TABLE IF NOT EXISTS` / additive `ALTER TABLE`) and skips seeding because the seed
   marker in `settings` is already present.
4. Re-run `supabase/migrations/0002_rls.sql` and `0003_storage.sql` if you restored into a new
   Supabase project (RLS/storage policies are not part of the app's SQL dump if you excluded
   them; `pg_restore` of a Supabase dump normally includes them).
5. Smoke-test: sign in as admin, open a recent order, check product page, verify a payment's
   allocations, check the audit log.
6. Remove maintenance mode.

> A restored database keeps its **admin accounts and password hashes**, so existing 2FA and
> passwords continue to work. Sessions are also restored; if the dump may have leaked, sign in
> as super admin and reset staff passwords or deactivate accounts, and delete rows from
> `sessions` to force everyone to sign in again.

---

## 2. Embedded PGlite (local evaluation only)

PGlite is a single-process embedded Postgres stored in `data/pglite/`. **Do not copy it while
the server is running** — files may be mid-write. Stop the dev/prod process first, then copy
the whole folder:

```powershell
# stop the Next.js process first
Copy-Item -Recurse data/pglite "backups/pglite-$(Get-Date -Format yyyyMMdd-HHmmss)"
```

Restore: stop the server, replace `data/pglite` with the backup folder, start the server.
If a copy is taken while the server was killed mid-write it may fail to open
(`PGlite failed to initialize properly`); this is one more reason PGlite is for local
evaluation only.

To migrate local data into Supabase, either re-seed (`SEED_DEMO=true`) or run
`pg_dump` against PGlite indirectly by completing the same flows in the Supabase-backed app.

---

## 3. Supabase Storage (media + private documents)

Storage objects are **not** included in `pg_dump`. The database only stores object paths/URLs.

```bash
# Using the Supabase CLI (logged in and linked, or with --project-ref)
supabase storage ls ss:///orva-media --recursive
supabase storage cp -r ss:///orva-media ./backups/storage/orva-media
supabase storage cp -r ss:///orva-private ./backups/storage/orva-private
```

Or download from **Storage** in the Supabase dashboard, or use the Storage API with the
service-role key. Keep `orva-private` backups encrypted and access-restricted — it holds vendor
KYC/business documents.

Restore:

```bash
supabase storage cp -r ./backups/storage/orva-media ss:///orva-media --recursive
supabase storage cp -r ./backups/storage/orva-private ss:///orva-private --recursive
```

If the bucket names or file paths change, database URLs (for public media) and document
`storage_path` values must keep matching the object keys — restore to the same paths.

For local fallback uploads, back up `data/uploads/` (stop the server or accept a
crash-consistent copy; media files are written atomically enough for occasional copies, but
prefer a stopped copy for consistency).

---

## 4. Secrets and configuration

| Item | Where | Backup advice |
| --- | --- | --- |
| `APP_SECRET` | Host env (or generated `data/.app-secret`) | Store in a password manager / secret vault. Without it, encrypted `runtime-config.json` cannot be decrypted. |
| `runtime-config.json` | `data/runtime-config.json` (0600) | Back up **together with** the matching `APP_SECRET`. It is useless alone. |
| Env vars | Host provider | Keep an encrypted copy of the variable list (not values in tickets/chat). |
| `data/admin-setup-token.txt` | Generated on first boot when `ADMIN_SETUP_TOKEN` unset | Not needed after the first admin exists; safe to discard. |
| `data/e2e-state.json` | Created by the E2E script | Test artifact only. |
| Paystack subaccount codes | Database (`vendor_subaccounts`) + Paystack dashboard | Backed up with the DB. `sk_test` subaccounts are not valid with `sk_live` keys — after switching from test to live keys you must refresh/recreate vendor subaccounts (Admin → Vendors). |
| Paystack transaction history & settlements | Paystack dashboard | Export/settlement reports from Paystack per your finance policy. |

---

## 5. Recommended backup policy

| Frequency | What | Retention | Where |
| --- | --- | --- | --- |
| Continuous / daily | Supabase managed backup or `pg_dump` | 14–30 days | Encrypted off-site bucket / Supabase |
| Weekly | `pg_dump` + Storage snapshot | 12 weeks | Encrypted off-site bucket |
| Before each release | `pg_dump` + snapshot of `data/runtime-config.json` (if used) | Until next successful release | Ops vault |
| On change | Secret manager export after rotating keys | 30 days (old versions) | Secret manager audit |

Always restore at least once into a staging database to verify the dump is usable — an
untested backup is only a hope.

---

## 6. Restore drill (staging)

1. Create a new staging database (Supabase free project works) and set staging env vars,
   including a **test** `PAYSTACK_SECRET_KEY` or mock mode (`ALLOW_MOCK_PAYMENTS=true`).
2. `pg_restore` the latest dump into it.
3. Point the storage buckets and copy `orva-media` (private docs optional for staging).
4. Boot the staging app. Verify:
   - `/admin` signs in with an existing admin account;
   - `/shop` lists products and images load;
   - a recent order detail shows items, payments, allocations and refunds;
   - the vendor dashboard shows earnings that match the commission records;
   - `GET /api/admin/supabase` health is green (for that environment).
5. Record how long the restore took (RTO) and the point-in-time of the dump (RPO) — this is the
   number to share with stakeholders.

---

## 7. Data deletion / privacy requests

Orders, payments and commission records are financial records — keep them per your legal and
tax obligations. For customer erasure requests, anonymize personal fields (name, email, phone,
addresses) on `customers`, `orders`, `customer_addresses` and `support_conversations`, and
delete their `notifications` and `sessions`, while retaining order amounts for accounting. The
`audit_logs` table is append-only and records admin actions, not customer content.
