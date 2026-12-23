import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { hashPassword, newId } from "@/lib/server/crypto";
import { isEmail, passwordProblem, str } from "@/lib/shared";

export const dynamic = "force-dynamic";

function cleanPhone(v: unknown): string {
  return String(v || "").replace(/[^\d+]/g, "").slice(0, 20);
}

/** GET /api/admin/riders — rider roster with live delivery counts. */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const rows = await db.query(
    `SELECT r.id, r.name, r.phone, r.email, r.vehicle, r.zone, r.status, r.notes, r.last_login_at, r.created_at,
            (SELECT count(*)::int FROM deliveries d WHERE d.rider_id = r.id AND d.status IN ('assigned','picked_up','in_transit')) AS active_deliveries,
            (SELECT count(*)::int FROM deliveries d WHERE d.rider_id = r.id AND d.status = 'delivered') AS delivered_count
     FROM riders r ORDER BY (r.status = 'active') DESC, r.name ASC`,
  );
  return jsonOk({
    riders: rows.rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      email: r.email || "",
      vehicle: r.vehicle || "",
      zone: r.zone || "",
      status: r.status,
      notes: r.notes || "",
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      activeDeliveries: Number(r.active_deliveries || 0),
      deliveredCount: Number(r.delivered_count || 0),
    })),
  });
}, { csrf: false });

/** POST /api/admin/riders — create a rider with portal login credentials. */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  const name = str(body.name, 120);
  const phone = cleanPhone(body.phone);
  const email = str(body.email, 200).toLowerCase();
  const password = String(body.password || "");
  const vehicle = str(body.vehicle, 100) || null;
  const zone = str(body.zone, 100) || null;
  const notes = str(body.notes, 500) || null;

  if (!name) throw new ApiError(400, "Rider name is required.");
  if (phone.replace(/\D/g, "").length < 7) throw new ApiError(400, "Enter a valid rider phone number.");
  if (!isEmail(email)) throw new ApiError(400, "Enter a valid rider email address — it is used to sign in to the rider portal.");
  const pwProblem = passwordProblem(password);
  if (pwProblem) throw new ApiError(400, pwProblem);

  const db = await getDb();
  const dupPhone = await db.query("SELECT id FROM riders WHERE phone = $1", [phone]);
  if (dupPhone.rows[0]) throw new ApiError(409, "A rider with this phone number already exists.");
  const dupEmail = await db.query("SELECT id FROM riders WHERE lower(email) = $1", [email]);
  if (dupEmail.rows[0]) throw new ApiError(409, "A rider with this email address already exists.");

  const id = newId("rdr");
  await db.query(
    "INSERT INTO riders (id, name, phone, email, password_hash, vehicle, zone, notes, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'active')",
    [id, name, phone, email, await hashPassword(password), vehicle, zone, notes],
  );
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "rider.created", entityType: "rider", entityId: id, metadata: { name, phone, email } });
  return jsonOk({ rider: { id, name, phone, email, vehicle: vehicle || "", zone: zone || "", status: "active", notes: notes || "" }, message: `${name} was added to the rider team.` }, 201);
});

/** PATCH /api/admin/riders — update details, reset portal password or suspend/reactivate. */
export const PATCH = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  const id = str(body.id, 80);
  if (!id) throw new ApiError(400, "Rider id is required.");
  const db = await getDb();
  const rider = (await db.query("SELECT * FROM riders WHERE id = $1", [id])).rows[0];
  if (!rider) throw new ApiError(404, "Rider not found.");

  if (body.action === "suspend" || body.action === "activate") {
    const status = body.action === "suspend" ? "suspended" : "active";
    await db.query("UPDATE riders SET status = $1, updated_at = now() WHERE id = $2", [status, id]);
    if (status === "suspended") {
      await db.query("DELETE FROM sessions WHERE audience = 'rider' AND actor_id = $1", [id]);
    }
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: `rider.${body.action}`, entityType: "rider", entityId: id });
    return jsonOk({ message: status === "suspended" ? "Rider suspended and signed out." : "Rider reactivated." });
  }

  if (body.action === "reset_password") {
    const password = String(body.password || "");
    const problem = passwordProblem(password);
    if (problem) throw new ApiError(400, problem);
    await db.query("UPDATE riders SET password_hash = $1, updated_at = now() WHERE id = $2", [await hashPassword(password), id]);
    await db.query("DELETE FROM sessions WHERE audience = 'rider' AND actor_id = $1", [id]);
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "rider.password_reset", entityType: "rider", entityId: id });
    return jsonOk({ message: "Rider password reset. Existing rider sessions were signed out." });
  }

  if (body.action && body.action !== "update") throw new ApiError(400, "Unknown rider action.");

  const name = body.name !== undefined ? str(body.name, 120) : rider.name;
  const phone = body.phone !== undefined ? cleanPhone(body.phone) : rider.phone;
  const email = body.email !== undefined ? str(body.email, 200).toLowerCase() : rider.email;
  const vehicle = body.vehicle !== undefined ? str(body.vehicle, 100) || null : rider.vehicle;
  const zone = body.zone !== undefined ? str(body.zone, 100) || null : rider.zone;
  const notes = body.notes !== undefined ? str(body.notes, 500) || null : rider.notes;
  if (!name) throw new ApiError(400, "Rider name is required.");
  if (phone.replace(/\D/g, "").length < 7) throw new ApiError(400, "Enter a valid rider phone number.");
  if (email && !isEmail(email)) throw new ApiError(400, "Enter a valid rider email address.");
  const dup = await db.query("SELECT id FROM riders WHERE (phone = $1 OR (lower(email) = $2 AND $2 <> '')) AND id <> $3", [phone, email || "", id]);
  if (dup.rows[0]) throw new ApiError(409, "Another rider already uses that phone number or email address.");
  await db.query("UPDATE riders SET name = $1, phone = $2, email = $3, vehicle = $4, zone = $5, notes = $6, updated_at = now() WHERE id = $7", [name, phone, email || null, vehicle, zone, notes, id]);
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "rider.updated", entityType: "rider", entityId: id });
  return jsonOk({ message: "Rider details updated." });
});
