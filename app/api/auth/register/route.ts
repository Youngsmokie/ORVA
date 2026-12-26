import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin, devLinksAllowed } from "@/lib/server/http";
import { hashPassword, newId, guestPasswordPlaceholder } from "@/lib/server/crypto";
import { startSession, rateLimit, recordAttempt, audit } from "@/lib/server/auth";
import { issueAuthToken } from "@/lib/server/tokens";
import { mergeGuestCart } from "@/lib/server/cart";
import { notify, notifyAdmins, deliverEmail, simpleEmailHtml } from "@/lib/server/notify";
import { isEmail, passwordProblem, str } from "@/lib/shared";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const first = str(body.firstName, 80);
  const last = str(body.lastName, 80);
  const email = str(body.email, 200).toLowerCase();
  const phone = str(body.phone, 30) || null;
  const password = String(body.password || "");
  if (!first || !last) throw new ApiError(400, "Please enter your first and last name.");
  if (!isEmail(email)) throw new ApiError(400, "Please enter a valid email address.");
  const pwProblem = passwordProblem(password);
  if (pwProblem) throw new ApiError(400, pwProblem);

  const db = await getDb();
  await rateLimit(db, { scope: "register", identifier: email, max: 5, windowSec: 900 });
  const existing = await db.query("SELECT id, is_guest, password_hash FROM customers WHERE lower(email) = $1", [email]);
  const hash = await hashPassword(password);
  let id: string;
  let claimed = false;

  if (existing.rows[0]) {
    const row = existing.rows[0];
    if (!row.is_guest) throw new ApiError(409, "An account with this email already exists. Try signing in instead.");
    // Claim a guest-checkout record: the shopper sets their own name and password.
    id = row.id;
    await db.query(
      "UPDATE customers SET first_name = $2, last_name = $3, phone = COALESCE($4, phone), password_hash = $5, is_guest = FALSE, updated_at = now() WHERE id = $1",
      [id, first, last, phone, hash],
    );
    claimed = true;
  } else {
    id = newId("cus");
    try {
      await db.query("INSERT INTO customers (id, first_name, last_name, email, phone, password_hash, is_guest) VALUES ($1,$2,$3,$4,$5,$6,FALSE)", [id, first, last, email, phone, hash]);
    } catch (err: any) {
      if (String(err?.message || "").includes("duplicate key")) throw new ApiError(409, "An account with this email already exists. Try signing in instead.");
      throw err;
    }
  }
  await recordAttempt(db, "register", email, req, true);
  await startSession(db, "customer", id, req);
  await mergeGuestCart(db, id).catch(() => undefined);

  const verifyToken = await issueAuthToken(db, "customer", id, "verify_email", 60 * 24);
  const verifyUrl = `${getOrigin(req)}/verify-email?token=${encodeURIComponent(verifyToken)}`;
  await deliverEmail(db, {
    to: email,
    subject: "Welcome to ORVA — confirm your email",
    html: simpleEmailHtml("Welcome to ORVA", `<p>Hi ${first},</p><p>Your ORVA account is ready. Please confirm your email address to finish setting up your account.</p>`, { label: "Verify email", url: verifyUrl }),
    text: `Welcome to ORVA! Verify your email: ${verifyUrl}`,
    template: "verify_email",
  });

  await notify(db, { audience: "customer", recipientId: id, type: "welcome", title: "Welcome to ORVA", body: "Your account is ready. Explore new arrivals, save favourites and check out faster.", link: "/shop" });
  if (!claimed) {
    await notifyAdmins(db, { type: "new_customer", title: "New customer registration", body: `${first} ${last} (${email}) just created an account.`, link: "/admin/customers", roles: ["super_admin", "admin", "support"] });
  }
  await audit(db, { actorType: "customer", actorId: id, actorEmail: email, action: claimed ? "customer.guest_claimed" : "customer.registered", entityType: "customer", entityId: id });

  return jsonOk({
    customer: { id, firstName: first, lastName: last, email },
    claimedGuestAccount: claimed,
    verificationRequired: true,
    devVerifyUrl: devLinksAllowed() ? verifyUrl : undefined,
  }, 201);
});
