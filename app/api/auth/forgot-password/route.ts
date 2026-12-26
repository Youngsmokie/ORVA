import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin, devLinksAllowed } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/auth";
import { issueAuthToken } from "@/lib/server/tokens";
import { deliverEmail, simpleEmailHtml } from "@/lib/server/notify";
import { isEmail, str } from "@/lib/shared";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const email = str(body.email, 200).toLowerCase();
  if (!isEmail(email)) throw new ApiError(400, "Please enter a valid email address.");
  const db = await getDb();
  await rateLimit(db, { scope: "forgot_password", identifier: email, max: 5, windowSec: 900 });
  const res = await db.query("SELECT id, first_name, status, is_guest FROM customers WHERE lower(email) = $1", [email]);
  const customer = res.rows[0];
  let devResetUrl: string | undefined;
  // Always respond with the same message to avoid disclosing which emails have accounts.
  // Guest-checkout records are included so shoppers can set a password and claim their order history.
  if (customer && customer.status === "active") {
    const token = await issueAuthToken(db, "customer", customer.id, "password_reset", 30);
    const url = `${getOrigin(req)}/reset-password?token=${encodeURIComponent(token)}`;
    await deliverEmail(db, {
      to: email,
      subject: "Reset your ORVA password",
      html: simpleEmailHtml("Reset your password", `<p>Hi ${customer.first_name},</p><p>We received a request to reset your ORVA password. This link expires in 30 minutes. If you didn't request it, you can safely ignore this email.</p>`, { label: "Choose a new password", url }),
      text: `Reset your ORVA password (expires in 30 minutes): ${url}`,
      template: "password_reset",
    });
    if (devLinksAllowed()) devResetUrl = url;
  }
  return jsonOk({ message: "If an account exists for that email, we've sent password reset instructions.", devResetUrl });
});
