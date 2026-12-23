import { getDb } from "@/lib/server/db";
import { jsonOk, readJson, route } from "@/lib/server/http";
import { requireApprovedVendor, audit } from "@/lib/server/auth";
import { requestSettlement, vendorSettlementTotals } from "@/lib/server/settlements";

export const dynamic = "force-dynamic";

/** GET /api/vendor/settlements — eligible earnings, totals, payout details and settlement history. */
export const GET = route(async () => {
  const vendor = await requireApprovedVendor();
  const db = await getDb();
  const [totals, settlements, profile] = await Promise.all([
    vendorSettlementTotals(db, vendor.id),
    db.query(
      `SELECT id, amount_minor, currency, status, payout_method, payout_reference, payout_note, error, bank_name, account_name,
              account_number_last4, requested_by, approved_by, approved_at, paid_at, failed_at, created_at, updated_at
       FROM settlements WHERE vendor_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [vendor.id],
    ),
    db.query("SELECT settlement_bank_name, settlement_bank_code, settlement_account_number, settlement_account_name, paystack_subaccount_code FROM vendors WHERE id = $1", [vendor.id]),
  ]);
  const p = profile.rows[0] || {};
  return jsonOk({
    totals,
    bank: {
      bankName: p.settlement_bank_name || "",
      bankCode: p.settlement_bank_code || "",
      accountName: p.settlement_account_name || "",
      accountLast4: p.settlement_account_number ? String(p.settlement_account_number).slice(-4) : "",
      hasAccount: Boolean(p.settlement_bank_name && p.settlement_account_number && p.settlement_account_name),
      paystackSubaccountCode: p.paystack_subaccount_code || null,
    },
    settlements: settlements.rows.map((s) => ({
      id: s.id,
      amountMinor: Number(s.amount_minor),
      currency: s.currency,
      status: s.status,
      payoutMethod: s.payout_method,
      reference: s.payout_reference,
      note: s.payout_note,
      error: s.error,
      bankName: s.bank_name,
      accountName: s.account_name,
      accountNumberLast4: s.account_number_last4,
      approvedBy: s.approved_by,
      approvedAt: s.approved_at ? new Date(s.approved_at).toISOString() : null,
      paidAt: s.paid_at ? new Date(s.paid_at).toISOString() : null,
      failedAt: s.failed_at ? new Date(s.failed_at).toISOString() : null,
      createdAt: new Date(s.created_at).toISOString(),
    })),
  });
}, { csrf: false });

/** POST /api/vendor/settlements — request a payout of all eligible earnings. */
export const POST = route(async (req) => {
  await readJson(req).catch(() => ({}));
  const vendor = await requireApprovedVendor();
  const db = await getDb();
  const res = await requestSettlement(db, vendor.id, { type: "vendor", id: vendor.id, email: vendor.email, name: vendor.business_name });
  return jsonOk({ settlement: res, message: res.message }, 201);
});
