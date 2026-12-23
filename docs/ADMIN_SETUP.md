# Admin setup & access control

ORVA has its own admin authentication — it does not use Supabase Auth or any third-party identity
provider. Admin sessions are separate from customer and vendor sessions.

## 1. First administrator (`/admin/setup`)

The first administrator is **never seeded automatically**. It can only be created while the `admins`
table is empty, and only with the one-time setup token.

1. Start ORVA (`npm run dev` or `npm start`).
2. Visit `/admin`. With no admins you are redirected to `/admin/setup`.
3. Supply the setup token:
   - the `ADMIN_SETUP_TOKEN` environment variable, if you set one; or
   - the random token ORVA generated on first boot, stored in `data/admin-setup-token.txt` (local
     deployments; on ephemeral/serverless hosts set `ADMIN_SETUP_TOKEN` yourself).
4. Choose name, email and a strong password (at least 8 characters with letters and numbers).
5. The account is created as **`super_admin`**, signed in, and the action is written to the audit log.
6. From then on `/admin/setup` refuses to create further admins (HTTP 403).

> Lost the token? If no admin exists yet, set `ADMIN_SETUP_TOKEN` to a value you know and restart the
> server; the environment value takes precedence. If an admin already exists, the setup route is
> permanently closed.

## 2. Signing in

- `/admin/login` — email + password.
- If the admin has TOTP enabled, a second step asks for the 6-digit authenticator code (the API returns
  HTTP 428 until a code is supplied).
- **5 failed attempts lock the account for 15 minutes** (per account; attempts are also rate limited per IP).
- Sessions use random 256-bit tokens; only their SHA-256 hashes are stored. Cookies are `HttpOnly`,
  `SameSite=Lax`, and `Secure` when served over HTTPS.
- **Forgot password** — `/admin/forgot-password` emails a one-time reset link valid for 30 minutes when
  Resend is configured; without email configured the link is returned as `devResetUrl` for local use
  only. Completing a reset revokes all sessions for that admin.
- Signing out (`POST /api/admin/auth {action:"logout"}`) revokes the current session.

## 3. Roles

| Capability | `super_admin` | `admin` | `support` |
| --- | :---: | :---: | :---: |
| Dashboard, orders, products (view) | ✓ | ✓ | ✓ read-only |
| Order status changes, refunds, reconciliation | ✓ | ✓ | — |
| Product create/edit/delete, moderation, categories | ✓ | ✓ | — |
| Vendors: approve/reject/suspend, subaccounts, commission, settlement, documents | ✓ | ✓ | view only (documents downloadable for review) |
| Customers: view, suspend/reactivate | ✓ | ✓ | view only |
| Payments & splits ledger, re-verify | ✓ | ✓ | view only |
| Support inbox: reply, resolve, reopen, assign | ✓ | ✓ | ✓ |
| Settings: view | ✓ | ✓ | ✓ |
| Settings: change | ✓ | ✓ | — |
| Audit log | ✓ | ✓ | — |
| Supabase Integration page | ✓ | ✓ read-only + test | — |
| Supabase credential save/clear, bucket setup | ✓ | — | — |
| Team & roles | ✓ | — | — |

Authorization is enforced in route handlers with `requireAdmin([...roles])`; the UI additionally hides
or disables controls according to the signed-in role. A support user calling a write endpoint directly
receives HTTP 403.

## 4. Two-factor authentication (TOTP)

Any admin can enable TOTP from **Admin → My account & 2FA**:

1. Press **Set up two-factor authentication**. ORVA shows a base32 setup key and an `otpauth://` URI.
2. Add the key to any TOTP authenticator app (Google Authenticator, Authy, 1Password, Microsoft
   Authenticator, …) using "Enter a setup key" or the URI.
3. Enter the current 6-digit code and press **Verify & enable 2FA**. The secret is only activated after
   a valid code (30-second time step, ±1 step tolerance for clock drift).
4. To turn 2FA off, confirm your password and a current code.

Admins without 2FA see a persistent warning banner in the admin sidebar. The server **requires** a code
at sign-in whenever `totp_enabled` is true.

## 5. Team management (super admin only)

**Admin → Team & roles** lists all admins with role, 2FA state, last sign-in and status.

- **Add member** — name, email, role, temporary password. Password rules are enforced server-side.
- **Change role** — `super_admin` ↔ `admin` ↔ `support`. Changing a role is audited.
- **Deactivate / reactivate** — deactivation revokes the member's sessions immediately; sign-in is
  blocked until reactivated. You cannot deactivate your own account.
- **Reset password** — the super admin sets a new password and (for other members) this signs the member
  out of every session. Share the new password over a secure channel; the member can change it from
  **My account**.
- **Guards** — the last active super admin cannot be demoted or deactivated; you cannot remove your own
  super admin role. These checks are enforced by the API and surfaced in the UI.

## 6. Account security

- **My account** lets every admin update their display name and password. Changing the password
  revokes all *other* sessions and keeps the current one.
- **Audit log** records admin sign-ins, setup, profile/password changes, team changes, product and
  vendor moderation, refunds, settings updates, integration changes and more — with actor, action,
  entity, metadata, IP and time. It is append-only (no delete endpoint).

## 7. Production checklist

- [ ] `APP_SECRET` set to a long random value and kept secret.
- [ ] `ADMIN_SETUP_TOKEN` set deliberately (or setup completed and the generated file removed).
- [ ] First super admin created via `/admin/setup`.
- [ ] 2FA enabled for every admin, especially super admins.
- [ ] `SEED_DEMO=false` (or unset with `NODE_ENV=production`).
- [ ] `ALLOW_MOCK_PAYMENTS=false` with real `PAYSTACK_SECRET_KEY`.
- [ ] Real contact/social/legal details entered in **Admin → Settings**.
- [ ] HTTPS termination in front of the app (so session cookies are `Secure`).
