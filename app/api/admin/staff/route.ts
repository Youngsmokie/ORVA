import { getDb } from "@/lib/server/db";
import type { Queryable } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit, revokeAllSessions } from "@/lib/server/auth";
import { hashPassword, newId, randomToken } from "@/lib/server/crypto";
import { isEmail, passwordProblem, str } from "@/lib/shared";

export const dynamic = "force-dynamic";
const ROLES = ["super_admin", "admin", "support"];

/** GET /api/admin/staff — every admin team member (super_admin only). */
export const GET = route(async () => {
  await requireAdmin(["super_admin"]);
  const db = await getDb();
  const rows = await db.query("SELECT id, name, email, role, is_active, totp_enabled, last_login_at, created_at FROM admins ORDER BY created_at ASC");
  return jsonOk({
    staff: rows.rows.map((a) => ({ id: a.id, name: a.name, email: a.email, role: a.role, isActive: Boolean(a.is_active), totpEnabled: Boolean(a.totp_enabled), lastLoginAt: a.last_login_at ? new Date(a.last_login_at).toISOString() : null, createdAt: new Date(a.created_at).toISOString() })),
  });
}, { csrf: false });

async function activeSuperAdmins(q: Queryable, excludeId?: string): Promise<number> {
  const r = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM admins WHERE role = 'super_admin' AND is_active = TRUE AND ($1::text IS NULL OR id <> $1)", [excludeId ?? null]);
  return Number(r.rows[0]?.c ?? 0);
}

/** POST /api/admin/staff { name, email, role, password } — create a team member. */
export const POST = route(async (req) => {
  const actor = await requireAdmin(["super_admin"]);
  const body = await readJson(req);
  const name = str(body.name, 100);
  const email = str(body.email, 200).toLowerCase();
  const role = String(body.role || "support");
  const password = String(body.password || "");
  if (name.length < 2) throw new ApiError(400, "Enter the team member's full name.");
  if (!isEmail(email)) throw new ApiError(400, "Enter a valid email address.");
  if (!ROLES.includes(role)) throw new ApiError(400, "Choose a valid role.");
  const pwProblem = passwordProblem(password);
  if (pwProblem) throw new ApiError(400, pwProblem);
  const db = await getDb();
  const dup = await db.query("SELECT id FROM admins WHERE lower(email) = $1", [email]);
  if (dup.rows[0]) throw new ApiError(409, "An administrator with this email already exists.");
  const id = newId("adm");
  await db.query("INSERT INTO admins (id, name, email, password_hash, role, is_active) VALUES ($1,$2,$3,$4,$5,TRUE)", [id, name, email, await hashPassword(password), role]);
  await audit(db, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: "admin.created", entityType: "admin", entityId: id, metadata: { email, role } });
  return jsonOk({ staff: { id, name, email, role, isActive: true }, message: `${name} was added as ${role.replace("_", " ")}. Share their sign-in details securely and ask them to enable 2FA.` }, 201);
});

/** PATCH /api/admin/staff { id, action: "role"|"deactivate"|"activate"|"reset_password", role?, password? } */
export const PATCH = route(async (req) => {
  const actor = await requireAdmin(["super_admin"]);
  const body = await readJson(req);
  const id = String(body.id || "");
  const db = await getDb();
  const target = (await db.query("SELECT id, name, email, role, is_active FROM admins WHERE id = $1", [id])).rows[0];
  if (!target) throw new ApiError(404, "Team member not found.");
  const action = String(body.action || "");

  if (action === "role") {
    const role = String(body.role || "");
    if (!ROLES.includes(role)) throw new ApiError(400, "Choose a valid role.");
    if (id === actor.id && role !== "super_admin") throw new ApiError(400, "You cannot change your own role away from super admin.");
    if (target.role === "super_admin" && target.is_active && role !== "super_admin" && (await activeSuperAdmins(db, id)) < 1) throw new ApiError(409, "At least one active super admin must remain.");
    await db.query("UPDATE admins SET role = $2, updated_at = now() WHERE id = $1", [id, role]);
    await audit(db, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: "admin.role_changed", entityType: "admin", entityId: id, metadata: { from: target.role, to: role, email: target.email } });
    return jsonOk({ message: `${target.name} is now ${role.replace("_", " ")}.` });
  }
  if (action === "deactivate") {
    if (id === actor.id) throw new ApiError(400, "You cannot deactivate your own account.");
    if (target.role === "super_admin" && target.is_active && (await activeSuperAdmins(db, id)) < 1) throw new ApiError(409, "At least one active super admin must remain.");
    await db.query("UPDATE admins SET is_active = FALSE, updated_at = now() WHERE id = $1", [id]);
    await revokeAllSessions(db, "admin", id);
    await audit(db, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: "admin.deactivated", entityType: "admin", entityId: id, metadata: { email: target.email } });
    return jsonOk({ message: `${target.name} was deactivated and signed out.` });
  }
  if (action === "activate") {
    await db.query("UPDATE admins SET is_active = TRUE, failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $1", [id]);
    await audit(db, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: "admin.activated", entityType: "admin", entityId: id, metadata: { email: target.email } });
    return jsonOk({ message: `${target.name} was reactivated.` });
  }
  if (action === "reset_password") {
    const problem = passwordProblem(String(body.password || ""));
    if (problem) throw new ApiError(400, problem);
    await db.query("UPDATE admins SET password_hash = $2, failed_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $1", [id, await hashPassword(String(body.password))]);
    if (id !== actor.id) await revokeAllSessions(db, "admin", id);
    await audit(db, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: "admin.password_reset_by_super", entityType: "admin", entityId: id, metadata: { email: target.email } });
    return jsonOk({ message: `Password for ${target.name} was reset.${id !== actor.id ? " Their sessions were signed out." : ""}` });
  }
  throw new ApiError(400, "Unknown staff action.");
});

void randomToken;
