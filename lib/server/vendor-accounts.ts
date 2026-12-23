import "server-only";
import type { Queryable } from "./db";
import { ApiError } from "./http";
import { newId } from "./crypto";
import { audit } from "./auth";
import { getPaymentMode, getSettings } from "./settings";
import { PaystackError, createSubaccount, fetchSubaccount, resolveAccount, updateSubaccount } from "./paystack";

export type VendorAccountRow = {
  id: string;
  vendor_id: string;
  paystack_subaccount_code: string | null;
  business_name: string;
  bank_code: string | null;
  bank_name: string | null;
  account_number_last4: string | null;
  account_name: string | null;
  percentage_charge: string | number;
  status: "not_created" | "active" | "failed" | "disabled";
  is_verified: boolean;
  is_mock: boolean;
  raw_response: any;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export function effectiveCommissionRate(settingsCommerce: { commissionRate: number }, vendorRate?: string | number | null): number {
  if (vendorRate !== null && vendorRate !== undefined && Number.isFinite(Number(vendorRate))) return Number(vendorRate);
  return Number(settingsCommerce.commissionRate);
}

async function upsertAccount(
  q: Queryable,
  vendorId: string,
  fields: {
    code: string | null;
    businessName: string;
    bankCode: string | null;
    bankName: string | null;
    last4: string | null;
    accountName: string | null;
    percentage: number;
    status: VendorAccountRow["status"];
    isVerified: boolean;
    isMock: boolean;
    raw: unknown;
    error: string | null;
  },
): Promise<void> {
  await q.query(
    `INSERT INTO vendor_subaccounts (id, vendor_id, paystack_subaccount_code, business_name, bank_code, bank_name, account_number_last4, account_name, percentage_charge, status, is_verified, is_mock, raw_response, last_error)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14)
     ON CONFLICT (vendor_id) DO UPDATE SET
       paystack_subaccount_code = EXCLUDED.paystack_subaccount_code, business_name = EXCLUDED.business_name,
       bank_code = EXCLUDED.bank_code, bank_name = EXCLUDED.bank_name, account_number_last4 = EXCLUDED.account_number_last4,
       account_name = EXCLUDED.account_name, percentage_charge = EXCLUDED.percentage_charge, status = EXCLUDED.status,
       is_verified = EXCLUDED.is_verified, is_mock = EXCLUDED.is_mock, raw_response = EXCLUDED.raw_response,
       last_error = EXCLUDED.last_error, updated_at = now()`,
    [
      newId("vsa"),
      vendorId,
      fields.code,
      fields.businessName,
      fields.bankCode,
      fields.bankName,
      fields.last4,
      fields.accountName,
      fields.percentage,
      fields.status,
      fields.isVerified,
      fields.isMock,
      fields.raw ? JSON.stringify(fields.raw) : null,
      fields.error,
    ],
  );
  await q.query("UPDATE vendors SET paystack_subaccount_code = $1, updated_at = now() WHERE id = $2", [fields.code, vendorId]);
}

/**
 * Create or refresh the Paystack subaccount for a vendor.
 * - In Paystack mode: resolves the settlement bank account with Paystack, then creates/updates
 *   the subaccount with the vendor's commission percentage charge.
 * - In mock mode: provisions a clearly-labelled mock subaccount (ACCT_mock_…) so the whole
 *   marketplace flow can be exercised without real money.
 */
export async function ensureVendorSubaccount(
  q: Queryable,
  vendorId: string,
  actor?: { id?: string; email?: string },
): Promise<{ code: string | null; status: VendorAccountRow["status"]; isMock: boolean; message: string }> {
  const vRes = await q.query("SELECT * FROM vendors WHERE id = $1", [vendorId]);
  const vendor = vRes.rows[0];
  if (!vendor) throw new ApiError(404, "Vendor not found.");
  const settings = await getSettings(q);
  const percentage = effectiveCommissionRate(settings.commerce, vendor.commission_rate);
  const existing = (await q.query<VendorAccountRow>("SELECT * FROM vendor_subaccounts WHERE vendor_id = $1", [vendorId])).rows[0];
  const pm = getPaymentMode();

  if (pm.mode !== "paystack") {
    const code = existing?.paystack_subaccount_code?.startsWith("ACCT_mock_") ? existing.paystack_subaccount_code : `ACCT_mock_${vendor.id.slice(-10)}`;
    await upsertAccount(q, vendorId, {
      code,
      businessName: vendor.business_name,
      bankCode: vendor.settlement_bank_code || null,
      bankName: vendor.settlement_bank_name || null,
      last4: vendor.settlement_account_number ? String(vendor.settlement_account_number).slice(-4) : null,
      accountName: vendor.settlement_account_name || null,
      percentage,
      status: "active",
      isVerified: true,
      isMock: true,
      raw: { mock: true, note: "Mock subaccount for local mode — no real Paystack subaccount exists." },
      error: null,
    });
    return { code, status: "active", isMock: true, message: "Mock subaccount ready (Paystack is not configured)." };
  }

  const bankCode = (vendor.settlement_bank_code || "").trim();
  const accountNumber = (vendor.settlement_account_number || "").trim();
  const givenName = (vendor.settlement_account_name || "").trim();
  if (!bankCode || !accountNumber || !givenName) {
    const msg = "Settlement details are incomplete: bank, account number and account name are required.";
    await upsertAccount(q, vendorId, {
      code: existing?.paystack_subaccount_code ?? null,
      businessName: vendor.business_name,
      bankCode: bankCode || null,
      bankName: vendor.settlement_bank_name || null,
      last4: accountNumber ? accountNumber.slice(-4) : null,
      accountName: givenName || null,
      percentage,
      status: "failed",
      isVerified: false,
      isMock: false,
      raw: existing?.raw_response ?? null,
      error: msg,
    });
    await audit(q, { actorType: "admin", actorId: actor?.id, actorEmail: actor?.email, action: "vendor.subaccount_failed", entityType: "vendor", entityId: vendorId, metadata: { error: msg } });
    throw new ApiError(400, msg);
  }

  try {
    // 1. Verify the bank account exists and get the bank-confirmed account name.
    let resolvedName = givenName;
    let nameMismatch = false;
    try {
      const resolved = await resolveAccount(accountNumber, bankCode);
      if (resolved?.account_name) {
        resolvedName = resolved.account_name;
        nameMismatch = resolvedName.trim().toLowerCase() !== givenName.trim().toLowerCase();
      }
    } catch (err) {
      if (err instanceof PaystackError && err.code === "not_configured") throw err;
      const msg = `Bank account verification failed: ${err instanceof Error ? err.message : "Paystack could not resolve the account"}`;
      await upsertAccount(q, vendorId, {
        code: existing?.paystack_subaccount_code ?? null,
        businessName: vendor.business_name,
        bankCode,
        bankName: vendor.settlement_bank_name || null,
        last4: accountNumber.slice(-4),
        accountName: givenName,
        percentage,
        status: "failed",
        isVerified: false,
        isMock: false,
        raw: existing?.raw_response ?? null,
        error: msg,
      });
      await audit(q, { actorType: "admin", actorId: actor?.id, actorEmail: actor?.email, action: "vendor.subaccount_failed", entityType: "vendor", entityId: vendorId, metadata: { error: msg } });
      throw new ApiError(400, msg);
    }

    const payload = {
      business_name: vendor.business_name,
      bank_code: bankCode,
      account_number: accountNumber,
      percentage_charge: percentage,
      description: `ORVA vendor — ${vendor.business_name}`.slice(0, 120),
      primary_contact_email: vendor.email,
      primary_contact_name: vendor.owner_name,
      primary_contact_phone: vendor.phone,
      settlement_bank: vendor.settlement_bank_name || undefined,
    };

    let sub: any;
    if (existing?.paystack_subaccount_code && !existing.is_mock) {
      // Subaccount already exists at Paystack — keep it in sync (commission, bank details).
      try {
        sub = await updateSubaccount(existing.paystack_subaccount_code, payload);
      } catch {
        sub = await fetchSubaccount(existing.paystack_subaccount_code);
      }
    } else {
      sub = await createSubaccount(payload);
    }
    const code = sub?.subaccount_code || existing?.paystack_subaccount_code;
    if (!code) throw new Error("Paystack did not return a subaccount code.");
    await upsertAccount(q, vendorId, {
      code,
      businessName: vendor.business_name,
      bankCode,
      bankName: vendor.settlement_bank_name || sub?.settlement_bank || null,
      last4: accountNumber.slice(-4),
      accountName: resolvedName,
      percentage,
      status: sub?.active === false ? "disabled" : "active",
      isVerified: Boolean(sub?.is_verified),
      isMock: false,
      raw: { subaccount: sub, resolved_account_name: resolvedName, name_mismatch: nameMismatch },
      error: null,
    });
    await audit(q, {
      actorType: actor?.id ? "admin" : "system",
      actorId: actor?.id,
      actorEmail: actor?.email,
      action: existing?.paystack_subaccount_code ? "vendor.subaccount_updated" : "vendor.subaccount_created",
      entityType: "vendor",
      entityId: vendorId,
      metadata: { subaccount_code: code, percentage_charge: percentage, name_mismatch: nameMismatch },
    });
    return { code, status: sub?.active === false ? "disabled" : "active", isMock: false, message: "Paystack subaccount is active." };
  } catch (err) {
    if (err instanceof PaystackError) {
      const msg = `Paystack subaccount error: ${err.message}`;
      await upsertAccount(q, vendorId, {
        code: existing?.paystack_subaccount_code ?? null,
        businessName: vendor.business_name,
        bankCode,
        bankName: vendor.settlement_bank_name || null,
        last4: accountNumber.slice(-4),
        accountName: givenName,
        percentage,
        status: "failed",
        isVerified: false,
        isMock: false,
        raw: existing?.raw_response ?? null,
        error: msg,
      });
      await audit(q, { actorType: "admin", actorId: actor?.id, actorEmail: actor?.email, action: "vendor.subaccount_failed", entityType: "vendor", entityId: vendorId, metadata: { error: msg } });
      throw new ApiError(502, msg);
    }
    throw err;
  }
}

/** Refresh a live Paystack subaccount's verification status (admin action). */
export async function refreshVendorSubaccount(q: Queryable, vendorId: string): Promise<VendorAccountRow | null> {
  const existing = (await q.query<VendorAccountRow>("SELECT * FROM vendor_subaccounts WHERE vendor_id = $1", [vendorId])).rows[0];
  if (!existing) return null;
  if (existing.is_mock || !existing.paystack_subaccount_code) return existing;
  const pm = getPaymentMode();
  if (pm.mode !== "paystack") return existing;
  try {
    const sub = await fetchSubaccount(existing.paystack_subaccount_code);
    const updated = await q.query<VendorAccountRow>(
      `UPDATE vendor_subaccounts SET is_verified = $1, status = $2, raw_response = $3::jsonb, last_error = NULL, updated_at = now() WHERE vendor_id = $4 RETURNING *`,
      [Boolean(sub.is_verified), sub.active === false ? "disabled" : "active", JSON.stringify({ ...(existing.raw_response || {}), subaccount: sub }), vendorId],
    );
    return updated.rows[0] ?? existing;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not refresh subaccount";
    await q.query("UPDATE vendor_subaccounts SET last_error = $1, updated_at = now() WHERE vendor_id = $2", [msg, vendorId]);
    throw new ApiError(502, `Could not refresh subaccount: ${msg}`);
  }
}
