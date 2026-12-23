import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit, revokeAllSessions, startSession } from "@/lib/server/auth";
import { generateTotpSecret, verifyTotp, otpauthUrl, hashPassword, verifyPassword } from "@/lib/server/crypto";
import { passwordProblem, str } from "@/lib/shared";

export const dynamic = "force-dynamic";

/** GET /api/admin/account */
export const GET = route(async () => {
  const admin = await requireAdmin();
  const db = await getDb();
  const row = (await db.query("SELECT id, name, email, role, totp_enabled, totp_pending_secret IS NOT NULL AS totp_pending, last_login_at, created_at FROM admins WHERE id = $1", [admin.id])).rows[0];
  return jsonOk({ admin: { id: row.id, name: row.name, email: row.email, role: row.role, totpEnabled: Boolean(row.totp_enabled), totpPending: Boolean(row.totp_pending) } });
}, { csrf: false });

/** POST /api/admin/account { action } — authenticator (TOTP), password and profile for the signed-in admin. */
export const POST = route(async (req) => {
  const admin = await requireAdmin();
  const db = await getDb();
  const body = await readJson(req);
  const action = String(body.action || "");
  switch (action) {
    case "totp-setup": {
      if (admin.totp_enabled) throw new ApiError(409, "Two-factor authentication is already enabled.");
      const secret = generateTotpSecret();
      await db.query("UPDATE admins SET totp_pending_secret = $2, updated_at = now() WHERE id = $1", [admin.id, secret]);
      return jsonOk({ secret, otpauthUrl: otpauthUrl(admin.email, secret, "ORVA Admin"), message: "Scan the key in your authenticator app, then enter the 6-digit code to enable 2FA." });
    }
    case "totp-enable": {
      if (admin.totp_enabled) throw new ApiError(409, "Two-factor authentication is already enabled.");
      const row = (await db.query("SELECT totp_pending_secret FROM admins WHERE id = $1", [admin.id])).rows[0];
      if (!row?.totp_pending_secret) throw new ApiError(400, "Start 2FA setup first.");
      if (!verifyTotp(row.totp_pending_secret, String(body.code || ""))) throw new ApiError(400, "That code isn't valid. Check your authenticator app and try again.");
      await db.query("UPDATE admins SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_enabled = TRUE, updated_at = now() WHERE id = $1", [admin.id]);
      await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "admin.2fa_enabled", entityType: "admin", entityId: admin.id });
      return jsonOk({ totpEnabled: true, message: "Two-factor authentication is now enabled." });
    }
    case "totp-disable": {
      if (!admin.totp_enabled) throw new ApiError(409, "Two-factor authentication is not enabled.");
      const row = (await db.query("SELECT password_hash, totp_secret FROM admins WHERE id = $1", [admin.id])).rows[0];
      const pwOk = await verifyPassword(String(body.password || ""), row.password_hash);
      if (!pwOk) throw new ApiError(401, "Your current password is incorrect.");
      if (!verifyTotp(row.totp_secret, String(body.code || ""))) throw new ApiError(400, "Enter a valid 6-digit authenticator code to disable 2FA.");
      await db.query("UPDATE admins SET totp_enabled = FALSE, totp_secret = NULL, totp_pending_secret = NULL, updated_at = now() WHERE id = $1", [admin.id]);
      await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "admin.2fa_disabled", entityType: "admin", entityId: admin.id });
      return jsonOk({ totpEnabled: false, message: "Two-factor authentication has been disabled." });
    }
    case "password": {
      const row = (await db.query("SELECT password_hash FROM admins WHERE id = $1", [admin.id])).rows[0];
      if (!(await verifyPassword(String(body.currentPassword || ""), row.password_hash))) throw new ApiError(401, "Your current password is incorrect.");
      const problem = passwordProblem(String(body.newPassword || ""));
      if (problem) throw new ApiError(400, problem);
      await db.query("UPDATE admins SET password_hash = $2, updated_at = now() WHERE id = $1", [admin.id, await hashPassword(String(body.newPassword))]);
      await revokeAllSessions(db, "admin", admin.id);
      await startSession(db, "admin", admin.id, req);
      await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "admin.password_changed", entityType: "admin", entityId: admin.id });
      return jsonOk({ message: "Password updated. Other sessions were signed out." });
    }
    case "profile": {
      const name = str(body.name, 100);
      if (name.length < 2) throw new ApiError(400, "Enter your full name.");
      await db.query("UPDATE admins SET name = $2, updated_at = now() WHERE id = $1", [admin.id, name]);
      await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "admin.profile_updated", entityType: "admin", entityId: admin.id });
      return jsonOk({ name, message: "Profile updated." });
    }
    default:
      throw new ApiError(400, "Unknown account action.");
  }
});
