import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getClientIp } from "@/lib/server/http";
import { verifyPassword } from "@/lib/server/crypto";
import { startSession, endSession, getCurrentRider, rateLimit, audit } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/** GET /api/rider/auth — current rider session. */
export const GET = route(async () => {
  const rider = await getCurrentRider();
  return jsonOk({ rider });
});

/** POST /api/rider/auth { action: "login", email | phone, password } | { action: "logout" } */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const action = String(body.action || "login");
  if (action === "logout") {
    await endSession("rider");
    return jsonOk({ loggedOut: true });
  }
  if (action !== "login") throw new ApiError(400, "Unknown action.");
  const identifier = String(body.email || body.phone || body.identifier || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!identifier || !password) throw new ApiError(400, "Enter your phone/email and password.");
  const db = await getDb();
  const ip = getClientIp(req);
  await rateLimit(db, { scope: "rider_login", identifier: `${identifier}|${ip}`, max: 8, windowSec: 600 });
  const phone = identifier.replace(/[^\d+]/g, "");
  const res = await db.query("SELECT * FROM riders WHERE lower(email) = $1 OR phone = $2 OR phone = $3", [identifier, identifier, phone]);
  const rider = res.rows[0];
  if (!rider || !rider.password_hash || !(await verifyPassword(password, rider.password_hash))) {
    await audit(db, { actorType: "rider", actorEmail: identifier, action: "rider.login_failed", ip });
    throw new ApiError(401, "Incorrect email/phone or password.");
  }
  if (rider.status !== "active") {
    await audit(db, { actorType: "rider", actorId: rider.id, actorEmail: rider.email || undefined, action: "rider.login_blocked", ip });
    throw new ApiError(403, "This rider account is suspended. Contact ORVA operations.");
  }
  await startSession(db, "rider", rider.id, req);
  await db.query("UPDATE riders SET last_login_at = now() WHERE id = $1", [rider.id]);
  await audit(db, { actorType: "rider", actorId: rider.id, actorEmail: rider.email || undefined, action: "rider.login", ip });
  return jsonOk({ rider: { id: rider.id, name: rider.name, phone: rider.phone, email: rider.email, vehicle: rider.vehicle, zone: rider.zone, status: rider.status } });
});
