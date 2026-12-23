import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getClientIp } from "@/lib/server/http";
import { verifyPassword } from "@/lib/server/crypto";
import { startSession, rateLimit, recordAttempt, audit } from "@/lib/server/auth";
import { mergeGuestCart } from "@/lib/server/cart";
import { isEmail, str } from "@/lib/shared";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const email = str(body.email, 200).toLowerCase();
  const password = String(body.password || "");
  if (!isEmail(email) || !password) throw new ApiError(400, "Please enter your email and password.");

  const db = await getDb();
  const ip = getClientIp(req);
  await rateLimit(db, { scope: "customer_login", identifier: `${email}|${ip}`, max: 6, windowSec: 600 });
  const res = await db.query("SELECT * FROM customers WHERE lower(email) = $1", [email]);
  const customer = res.rows[0];
  const ok = customer ? await verifyPassword(password, customer.password_hash) : await verifyPassword(password, "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAA");
  if (!customer || !ok) {
    await recordAttempt(db, "customer_login", `${email}|${ip}`, req, false);
    await recordAttempt(db, "customer_login_user", email, req, false);
    throw new ApiError(401, "Incorrect email or password. If you checked out as a guest, use “Forgot password” to set a password for your account.");
  }
  if (customer.status !== "active") {
    await recordAttempt(db, "customer_login", `${email}|${ip}`, req, false);
    throw new ApiError(403, "Your account has been suspended. Please contact ORVA support.");
  }
  await recordAttempt(db, "customer_login", `${email}|${ip}`, req, true);
  await startSession(db, "customer", customer.id, req);
  await db.query("UPDATE customers SET last_login_at = now() WHERE id = $1", [customer.id]);
  await mergeGuestCart(db, customer.id).catch(() => undefined);
  await audit(db, { actorType: "customer", actorId: customer.id, actorEmail: customer.email, action: "customer.login", ip });
  return jsonOk({ customer: { id: customer.id, firstName: customer.first_name, lastName: customer.last_name, email: customer.email } });
});
