import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin, getClientIp } from "@/lib/server/http";
import { hashPassword, verifyPassword, newId } from "@/lib/server/crypto";
import { startSession, endSession, getCurrentVendor, rateLimit, recordAttempt, audit, revokeAllSessions } from "@/lib/server/auth";
import { issueAuthToken, peekAuthToken, consumeAuthToken } from "@/lib/server/tokens";
import { applyVendor, changeVendorStatus, uniqueVendorSlug, validateVendorApplication, VENDOR_CATEGORIES, vendorSupplyInfo } from "@/lib/server/vendors";
import { notifyAdmins, deliverEmail, simpleEmailHtml } from "@/lib/server/notify";
import { isEmail, passwordProblem, str } from "@/lib/shared";

export const dynamic = "force-dynamic";

/** GET /api/vendor — session info + Paystack-supported bank list for settlement setup. */
export const GET = route(async () => {
  const vendor = await getCurrentVendor();
  if (!vendor) return jsonOk({ vendor: null, categories: VENDOR_CATEGORIES });
  const db = await getDb();
  const sub = (await db.query("SELECT * FROM vendor_subaccounts WHERE vendor_id = $1", [vendor.id])).rows[0] || null;
  const history = await db.query("SELECT status, note, actor_type, created_at FROM vendor_status_history WHERE vendor_id = $1 ORDER BY created_at DESC LIMIT 10", [vendor.id]);
  return jsonOk({
    vendor: {
      id: vendor.id,
      ownerName: vendor.owner_name,
      businessName: vendor.business_name,
      email: vendor.email,
      phone: vendor.phone,
      description: vendor.description,
      businessCategory: vendor.business_category,
      location: vendor.location,
      city: vendor.city,
      region: vendor.region,
      businessRegNo: vendor.business_reg_no,
      tin: vendor.tin,
      website: vendor.website,
      status: vendor.status,
      statusNote: vendor.status_note,
      settlementBankName: vendor.settlement_bank_name,
      settlementBankCode: vendor.settlement_bank_code,
      settlementAccountNumber: vendor.settlement_account_number,
      settlementAccountName: vendor.settlement_account_name,
      commissionRate: vendor.commission_rate === null ? null : Number(vendor.commission_rate),
      slug: vendor.slug,
      logoUrl: vendor.logo_url,
    },
    subaccount: sub ? { code: sub.paystack_subaccount_code, status: sub.status, isVerified: sub.is_verified, isMock: sub.is_mock, lastError: sub.last_error, percentage: Number(sub.percentage_charge) } : null,
    history: history.rows.map((h) => ({ status: h.status, note: h.note, actorType: h.actor_type, createdAt: new Date(h.created_at).toISOString() })),
  });
}, { csrf: false });

/** POST /api/vendor { action, ... } — apply / login / logout / forgot-password / reset-password / verify-email */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const action = String(body.action || "");
  const db = await getDb();

  switch (action) {
    case "apply": {
      const ip = getClientIp(req);
      await rateLimit(db, { scope: "vendor_apply", identifier: ip, max: 8, windowSec: 3600 });
      const vendor = await applyVendor(db, body);
      const token = await issueAuthToken(db, "vendor", vendor.id, "verify_email", 60 * 24);
      const verifyUrl = `${getOrigin(req)}/vendor/verify-email?token=${encodeURIComponent(token)}`;
      await deliverEmail(db, {
        to: vendor.email,
        subject: "Confirm your ORVA vendor email",
        html: simpleEmailHtml("Confirm your business email", `<p>Hi ${vendor.ownerName},</p><p>Please confirm the email address for <strong>${vendor.businessName}</strong> so we can keep you updated about your application.</p>`, { label: "Verify email", url: verifyUrl }),
        text: `Confirm your ORVA vendor email: ${verifyUrl}`,
        template: "vendor_verify_email",
      });
      await startSession(db, "vendor", vendor.id, req);
      await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "vendor.applied", entityType: "vendor", entityId: vendor.id });
      return jsonOk({ vendor, devVerifyUrl: process.env.RESEND_API_KEY ? undefined : verifyUrl, message: "Application submitted. Your store is pending review by ORVA." }, 201);
    }
    case "login": {
      const email = str(body.email, 200).toLowerCase();
      const password = String(body.password || "");
      if (!isEmail(email) || !password) throw new ApiError(400, "Enter your email and password.");
      const ip = getClientIp(req);
      await rateLimit(db, { scope: "vendor_login", identifier: `${email}|${ip}`, max: 6, windowSec: 600 });
      const row = (await db.query("SELECT * FROM vendors WHERE lower(email) = $1", [email])).rows[0];
      const ok = row ? await verifyPassword(password, row.password_hash) : await verifyPassword(password, "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAA");
      if (!row || !ok) {
        await recordAttempt(db, "vendor_login", `${email}|${ip}`, req, false);
        if (row && (row.status === "rejected")) throw new ApiError(403, "This vendor application was not approved. Please contact ORVA partnerships.");
        throw new ApiError(401, "Incorrect email or password.");
      }
      await recordAttempt(db, "vendor_login", `${email}|${ip}`, req, true);
      await startSession(db, "vendor", row.id, req);
      await db.query("UPDATE vendors SET last_login_at = now() WHERE id = $1", [row.id]);
      await audit(db, { actorType: "vendor", actorId: row.id, actorEmail: row.email, action: "vendor.login", ip });
      return jsonOk({ vendor: { id: row.id, businessName: row.business_name, status: row.status } });
    }
    case "logout": {
      await endSession("vendor");
      return jsonOk({ loggedOut: true });
    }
    case "forgot-password": {
      const email = str(body.email, 200).toLowerCase();
      if (!isEmail(email)) throw new ApiError(400, "Enter a valid email address.");
      await rateLimit(db, { scope: "vendor_forgot", identifier: email, max: 5, windowSec: 900 });
      const row = (await db.query("SELECT id, owner_name FROM vendors WHERE lower(email) = $1", [email])).rows[0];
      let devResetUrl: string | undefined;
      if (row) {
        const token = await issueAuthToken(db, "vendor", row.id, "password_reset", 30);
        const url = `${getOrigin(req)}/vendor/reset-password?token=${encodeURIComponent(token)}`;
        await deliverEmail(db, {
          to: email,
          subject: "Reset your ORVA vendor password",
          html: simpleEmailHtml("Reset your vendor password", `<p>Hi ${row.owner_name},</p><p>We received a request to reset your ORVA vendor account password. This link expires in 30 minutes.</p>`, { label: "Choose a new password", url }),
          text: `Reset your ORVA vendor password (expires in 30 minutes): ${url}`,
          template: "vendor_password_reset",
        });
        if (!process.env.RESEND_API_KEY) devResetUrl = url;
      }
      return jsonOk({ message: "If a vendor account exists for that email, we've sent password reset instructions.", devResetUrl });
    }
    case "reset-password": {
      const token = String(body.token || "");
      const password = String(body.password || "");
      const problem = passwordProblem(password);
      if (problem) throw new ApiError(400, problem);
      const actorId = await peekAuthToken(db, "vendor", "password_reset", token);
      if (!actorId) throw new ApiError(400, "This reset link is invalid or has expired. Please request a new one.");
      const consumed = await consumeAuthToken(db, "vendor", "password_reset", token);
      if (!consumed) throw new ApiError(400, "This reset link is invalid or has expired. Please request a new one.");
      await db.query("UPDATE vendors SET password_hash = $2, updated_at = now() WHERE id = $1", [consumed, await hashPassword(password)]);
      await revokeAllSessions(db, "vendor", consumed);
      return jsonOk({ message: "Your password has been updated. You can now sign in." });
    }
    case "verify-email": {
      const token = String(body.token || "");
      const actorId = await consumeAuthToken(db, "vendor", "verify_email", token);
      if (!actorId) throw new ApiError(400, "This verification link is invalid or has expired.");
      await db.query("UPDATE vendors SET email_verified_at = now(), updated_at = now() WHERE id = $1", [actorId]);
      return jsonOk({ verified: true, message: "Your business email has been verified." });
    }
    case "resend-verification": {
      const vendor = await getCurrentVendor();
      if (!vendor) throw new ApiError(401, "Sign in to your vendor account.");
      if (vendor.email_verified_at) return jsonOk({ message: "Your email is already verified." });
      const token = await issueAuthToken(db, "vendor", vendor.id, "verify_email", 60 * 24);
      const url = `${getOrigin(req)}/vendor/verify-email?token=${encodeURIComponent(token)}`;
      await deliverEmail(db, {
        to: vendor.email,
        subject: "Confirm your ORVA vendor email",
        html: simpleEmailHtml("Confirm your business email", `<p>Hi ${vendor.owner_name},</p><p>Please confirm the email address for <strong>${vendor.business_name}</strong>.</p>`, { label: "Verify email", url }),
        text: `Confirm your ORVA vendor email: ${url}`,
        template: "vendor_verify_email",
      });
      return jsonOk({ message: "Verification email sent.", devVerifyUrl: process.env.RESEND_API_KEY ? undefined : url });
    }
    case "supply_info": {
      const vendor = await getCurrentVendor();
      if (!vendor) throw new ApiError(401, "Sign in to your vendor account.");
      await vendorSupplyInfo(db, vendor.id, String(body.message || ""));
      return jsonOk({ message: "Thank you — your information was sent to the ORVA partnerships team." });
    }
    case "profile": {
      const vendor = await getCurrentVendor();
      if (!vendor) throw new ApiError(401, "Sign in to your vendor account.");
      const merged = {
        ownerName: body.ownerName ?? vendor.owner_name,
        businessName: body.businessName ?? vendor.business_name,
        email: vendor.email,
        phone: body.phone ?? vendor.phone,
        description: body.description ?? vendor.description,
        businessCategory: body.businessCategory ?? vendor.business_category,
        location: body.location ?? vendor.location,
        region: body.region ?? vendor.region,
        businessRegNo: body.businessRegNo ?? vendor.business_reg_no ?? "",
        tin: body.tin ?? vendor.tin ?? "",
        website: body.website ?? vendor.website ?? "",
        settlementBankName: body.settlementBankName ?? vendor.settlement_bank_name ?? "",
        settlementAccountNumber: body.settlementAccountNumber ?? vendor.settlement_account_number ?? "",
        settlementAccountName: body.settlementAccountName ?? vendor.settlement_account_name ?? "",
      };
      if (body.password) {
        const problem = passwordProblem(String(body.password));
        if (problem) throw new ApiError(400, problem);
      }
      // Validate the same rules as applying (password is optional here).
      const errs = validateVendorApplication({ ...merged, password: "Placeholder1" });
      if (Object.keys(errs).length > 0) throw new ApiError(400, Object.values(errs)[0], { fields: errs });
      const settlementChanged =
        merged.settlementBankName !== (vendor.settlement_bank_name ?? "") ||
        merged.settlementAccountNumber !== (vendor.settlement_account_number ?? "") ||
        merged.settlementAccountName !== (vendor.settlement_account_name ?? "");
      await db.query(
        `UPDATE vendors SET owner_name = $2, business_name = $3, phone = $4, description = $5, business_category = $6, location = $7, region = $8,
           business_reg_no = $9, tin = $10, website = $11, settlement_bank_name = $12, settlement_account_number = $13, settlement_account_name = $14,
           settlement_bank_code = CASE WHEN $15 THEN NULL ELSE settlement_bank_code END,
           updated_at = now() WHERE id = $1`,
        [vendor.id, str(merged.ownerName, 120), str(merged.businessName, 160), str(merged.phone, 30), str(merged.description, 2000), str(merged.businessCategory, 60), str(merged.location, 160), str(merged.region, 80), str(merged.businessRegNo, 80) || null, str(merged.tin, 40) || null, str(merged.website, 200) || null, str(merged.settlementBankName, 120), str(merged.settlementAccountNumber, 30).replace(/\s/g, ""), str(merged.settlementAccountName, 120), settlementChanged],
      );
      if (settlementChanged) {
        await db.query("UPDATE vendor_subaccounts SET is_verified = FALSE, last_error = 'Settlement details changed — an administrator must refresh the Paystack subaccount.', updated_at = now() WHERE vendor_id = $1", [vendor.id]);
        await notifyAdmins(db, { type: "vendor_settlement_changed", title: `${merged.businessName} updated settlement details`, body: "Review the new bank details and refresh the Paystack subaccount.", link: "/admin/vendors", data: { vendorId: vendor.id } });
      }
      if (body.password) {
        await db.query("UPDATE vendors SET password_hash = $2 WHERE id = $1", [vendor.id, await hashPassword(String(body.password))]);
        await revokeAllSessions(db, "vendor", vendor.id);
        await startSession(db, "vendor", vendor.id, req);
      }
      await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "vendor.profile_updated", entityType: "vendor", entityId: vendor.id, metadata: { settlementChanged } });
      return jsonOk({ message: settlementChanged ? "Profile saved. Because your settlement details changed, ORVA will re-verify your payouts before your next payout." : "Profile saved." });
    }
    case "email": {
      const vendor = await getCurrentVendor();
      if (!vendor) throw new ApiError(401, "Sign in to your vendor account.");
      const email = str(body.email, 200).toLowerCase();
      if (!isEmail(email)) throw new ApiError(400, "Enter a valid email address.");
      const dup = await db.query("SELECT id FROM vendors WHERE lower(email) = $1 AND id <> $2", [email, vendor.id]);
      if (dup.rows[0]) throw new ApiError(409, "That email is already used by another vendor account.");
      await db.query("UPDATE vendors SET email = $2, email_verified_at = NULL, updated_at = now() WHERE id = $1", [vendor.id, email]);
      const token = await issueAuthToken(db, "vendor", vendor.id, "verify_email", 60 * 24);
      const url = `${getOrigin(req)}/vendor/verify-email?token=${encodeURIComponent(token)}`;
      await deliverEmail(db, { to: email, subject: "Confirm your new ORVA vendor email", html: simpleEmailHtml("Confirm your new email", `<p>Please confirm this email address for your ORVA vendor account.</p>`, { label: "Verify email", url }), text: `Verify your ORVA vendor email: ${url}`, template: "vendor_verify_email" });
      return jsonOk({ message: "Email updated. Please verify your new address.", devVerifyUrl: process.env.RESEND_API_KEY ? undefined : url });
    }
    default:
      throw new ApiError(400, "Unknown vendor action.");
  }
});
