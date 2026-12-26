import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin, devLinksAllowed } from "@/lib/server/http";
import { consumeAuthToken, issueAuthToken } from "@/lib/server/tokens";
import { requireCustomer, audit } from "@/lib/server/auth";
import { deliverEmail, simpleEmailHtml } from "@/lib/server/notify";
import { isEmail, str } from "@/lib/shared";

/** POST /api/auth/verify-email  { token } — confirm a customer's email address. */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const token = String(body.token || "");
  if (!token) throw new ApiError(400, "Verification token is missing.");
  const db = await getDb();
  const actorId = await consumeAuthToken(db, "customer", "verify_email", token);
  if (!actorId) throw new ApiError(400, "This verification link is invalid or has expired. Sign in and request a new one.");
  await db.query("UPDATE customers SET email_verified_at = now(), updated_at = now() WHERE id = $1", [actorId]);
  await audit(db, { actorType: "customer", actorId, action: "customer.email_verified", entityType: "customer", entityId: actorId });
  return jsonOk({ verified: true, message: "Your email address has been verified." });
});

/** PUT /api/auth/verify-email  { email } — resend the verification email (signed-in customer). */
export const PUT = route(async (req) => {
  const customer = await requireCustomer();
  if (customer.email_verified_at) return jsonOk({ alreadyVerified: true, message: "Your email is already verified." });
  const body = await readJson(req).catch(() => ({}) as any);
  const email = str(body.email, 200).toLowerCase() || customer.email;
  if (!isEmail(email)) throw new ApiError(400, "Please enter a valid email address.");
  const db = await getDb();
  if (email !== customer.email) {
    const dup = await db.query("SELECT id FROM customers WHERE lower(email) = $1 AND id <> $2", [email, customer.id]);
    if (dup.rows[0]) throw new ApiError(409, "That email address is already in use.");
    await db.query("UPDATE customers SET email = $2, email_verified_at = NULL, updated_at = now() WHERE id = $1", [customer.id, email]);
  }
  const token = await issueAuthToken(db, "customer", customer.id, "verify_email", 60 * 24);
  const url = `${getOrigin(req)}/verify-email?token=${encodeURIComponent(token)}`;
  const delivery = await deliverEmail(db, {
    to: email,
    subject: "Confirm your ORVA email address",
    html: simpleEmailHtml("Confirm your email", `<p>Hi ${customer.first_name},</p><p>Please confirm this email address for your ORVA account.</p>`, { label: "Verify email", url }),
    text: `Verify your ORVA email: ${url}`,
    template: "verify_email",
  });
  return jsonOk({ message: "If email delivery is configured, a new verification link is on its way.", delivery: delivery.status, devVerifyUrl: devLinksAllowed() ? url : undefined });
});
