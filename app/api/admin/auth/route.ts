import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin, getClientIp, devLinksAllowed } from "@/lib/server/http";
import { hashPassword, verifyPassword, verifyTotp, newId, randomToken, sha256hex, timingSafeEqualStr } from "@/lib/server/crypto";
import { startSession, endSession, getCurrentAdmin, getCurrentCustomer, rateLimit, recordAttempt, audit, revokeAllSessions } from "@/lib/server/auth";
import { getSetupToken } from "@/lib/server/runtime-config";
import { notifyAdmins, deliverEmail, simpleEmailHtml } from "@/lib/server/notify";
import { isEmail, passwordProblem, str } from "@/lib/shared";

export const dynamic = "force-dynamic";

async function adminCount(): Promise<number> {
  const db = await getDb();
  const r = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM admins");
  return Number(r.rows[0]?.c ?? 0);
}

/** GET /api/admin/auth — who am I + whether first-run setup is still required. */
export const GET = route(async () => {
  const db = await getDb();
  const admin = await getCurrentAdmin();
  const count = await adminCount();
  return jsonOk({
    setupRequired: count === 0,
    admin: admin ? { id: admin.id, name: admin.name, email: admin.email, role: admin.role, totpEnabled: admin.totp_enabled } : null,
  });
}, { csrf: false });

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

/** POST /api/admin/auth { action } */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const action = String(body.action || "");
  const db = await getDb();

  switch (action) {
    case "setup": {
      // First administrator can ONLY be created when no admin exists, with the one-time setup token.
      const count = await adminCount();
      if (count > 0) throw new ApiError(403, "Administrator setup has already been completed. Please sign in.");
      const ip = getClientIp(req);
      await rateLimit(db, { scope: "admin_setup", identifier: ip, max: 8, windowSec: 900 });
      const provided = String(body.setupToken || "").trim();
      const setup = getSetupToken();
      // A generated token file only exists on the local server. On a hosted deployment
      // (read-only filesystem) nobody can read it, so setup must use the env variable.
      if (setup.source !== "env" && (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV)) {
        throw new ApiError(503, "Administrator setup needs the ADMIN_SETUP_TOKEN environment variable. Add it in your hosting settings, redeploy, then try again.");
      }
      const expected = setup.token;
      if (!provided || !timingSafeEqualStr(provided, expected)) {
        await recordAttempt(db, "admin_setup", ip, req, false);
        throw new ApiError(403, "Invalid setup token. Use the ADMIN_SETUP_TOKEN from your server environment (or data/admin-setup-token.txt).");
      }
      const name = str(body.name, 100);
      const email = str(body.email, 200).toLowerCase();
      const password = String(body.password || "");
      if (name.length < 2) throw new ApiError(400, "Enter your full name.");
      if (!isEmail(email)) throw new ApiError(400, "Enter a valid email address.");
      const pwProblem = passwordProblem(password);
      if (pwProblem) throw new ApiError(400, pwProblem);
      const id = newId("adm");
      await db.query("INSERT INTO admins (id, name, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,'super_admin',TRUE)", [id, name, email, await hashPassword(password)]);
      await recordAttempt(db, "admin_setup", ip, req, true);
      await startSession(db, "admin", id, req);
      await audit(db, { actorType: "admin", actorId: id, actorEmail: email, action: "admin.setup_completed", entityType: "admin", entityId: id, ip });
      return jsonOk({ admin: { id, name, email, role: "super_admin" }, message: "Super admin account created." }, 201);
    }
    case "login": {
      const email = str(body.email, 200).toLowerCase();
      const password = String(body.password || "");
      if (!isEmail(email) || !password) throw new ApiError(400, "Enter your email and password.");
      // No admin account exists yet: the setup token is not a login password.
      if ((await adminCount()) === 0) {
        throw new ApiError(409, "No administrator account exists yet. Open /admin/setup and use your one-time setup token to create the first admin account (with your own email and password). Then sign in here.");
      }
      const ip = getClientIp(req);
      await rateLimit(db, { scope: "admin_login", identifier: `${email}|${ip}`, max: 8, windowSec: 600 });
      const row = (await db.query("SELECT * FROM admins WHERE lower(email) = $1", [email])).rows[0];
      if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
        const mins = Math.ceil((new Date(row.locked_until).getTime() - Date.now()) / 60000);
        throw new ApiError(429, `This account is temporarily locked after too many failed attempts. Try again in ${mins} minute(s).`);
      }
      const ok = row ? await verifyPassword(password, row.password_hash) : await verifyPassword(password, "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAA");
      if (!row || !ok || !row.is_active) {
        await recordAttempt(db, "admin_login", `${email}|${ip}`, req, false);
        if (row) {
          const failed = Number(row.failed_attempts || 0) + 1;
          const lock = failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null;
          await db.query("UPDATE admins SET failed_attempts = $2, locked_until = COALESCE($3, locked_until) WHERE id = $1", [row.id, lock ? 0 : failed, lock]);
        }
        throw new ApiError(401, "Incorrect email or password.");
      }
      if (row.totp_enabled) {
        const code = String(body.totp || body.code || "").trim();
        if (!code) throw new ApiError(428, "Enter the 6-digit code from your authenticator app.");
        if (!verifyTotp(row.totp_secret, code)) {
          await recordAttempt(db, "admin_login", `${email}|${ip}`, req, false);
          throw new ApiError(401, "That authenticator code is not valid. Please try again.");
        }
      }
      await db.query("UPDATE admins SET failed_attempts = 0, locked_until = NULL, last_login_at = now(), updated_at = now() WHERE id = $1", [row.id]);
      await recordAttempt(db, "admin_login", `${email}|${ip}`, req, true);
      await startSession(db, "admin", row.id, req);
      await audit(db, { actorType: "admin", actorId: row.id, actorEmail: row.email, action: "admin.login", ip });
      return jsonOk({ admin: { id: row.id, name: row.name, email: row.email, role: row.role }, message: "Signed in." });
    }
    case "logout": {
      const admin = await getCurrentAdmin();
      await endSession("admin", db);
      if (admin) await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "admin.logout" });
      return jsonOk({ loggedOut: true });
    }
    case "forgot-password": {
      const email = str(body.email, 200).toLowerCase();
      if (!isEmail(email)) throw new ApiError(400, "Enter a valid email address.");
      await rateLimit(db, { scope: "admin_forgot", identifier: email, max: 5, windowSec: 900 });
      const row = (await db.query("SELECT id, name, email FROM admins WHERE lower(email) = $1 AND is_active = TRUE", [email])).rows[0];
      let devResetUrl: string | undefined;
      if (row) {
        const token = randomToken(32);
        const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
        // Invalidate earlier admin reset tokens for this admin.
        await db.query("DELETE FROM settings WHERE key LIKE 'admin_pwreset_%' AND value->>'adminId' = $1", [row.id]);
        await db.query("INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)", [`admin_pwreset_${sha256hex(token)}`, JSON.stringify({ adminId: row.id, expiresAt })]);
        const url = `${getOrigin(req)}/admin/reset-password?token=${encodeURIComponent(token)}`;
        await deliverEmail(db, {
          to: email,
          subject: "Reset your ORVA admin password",
          html: simpleEmailHtml("Reset your admin password", `<p>Hi ${row.name},</p><p>We received a request to reset your ORVA admin password. This link expires in 30 minutes. If you didn't request it, you can ignore this email.</p>`, { label: "Choose a new password", url }),
          text: `Reset your ORVA admin password (expires in 30 minutes): ${url}`,
          template: "admin_password_reset",
        });
        if (devLinksAllowed()) devResetUrl = url;
      }
      return jsonOk({ message: "If an administrator account exists for that email, reset instructions have been sent.", devResetUrl });
    }
    case "reset-password": {
      const token = String(body.token || "");
      const password = String(body.password || "");
      const pwProblem = passwordProblem(password);
      if (pwProblem) throw new ApiError(400, pwProblem);
      if (!token || token.length < 20) throw new ApiError(400, "This reset link is invalid or has expired.");
      const key = `admin_pwreset_${sha256hex(token)}`;
      const rec = (await db.query("SELECT key, value FROM settings WHERE key = $1", [key])).rows[0];
      if (!rec || new Date(rec.value?.expiresAt || 0).getTime() < Date.now()) throw new ApiError(400, "This reset link is invalid or has expired. Please request a new one.");
      await db.query("DELETE FROM settings WHERE key = $1", [key]);
      await db.query("UPDATE admins SET password_hash = $2, failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $1", [rec.value.adminId, await hashPassword(password)]);
      await revokeAllSessions(db, "admin", rec.value.adminId);
      await audit(db, { actorType: "admin", actorId: rec.value.adminId, action: "admin.password_reset" });
      return jsonOk({ message: "Your password has been updated. Please sign in." });
    }
    default:
      throw new ApiError(400, "Unknown action.");
  }
});
