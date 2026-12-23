import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { getSettings } from "@/lib/server/settings";
import { approveSettlement, cancelSettlement, markSettlementFailed, markSettlementPaid, requestSettlement, type SettlementInput } from "@/lib/server/settlements";

export const dynamic = "force-dynamic";

/** GET /api/admin/settlements — payout ledger across all vendors. */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const [rows, counts, settings] = await Promise.all([
    db.query(
      `SELECT s.*, v.business_name, v.email AS vendor_email,
              (SELECT count(*)::int FROM settlement_items si WHERE si.settlement_id = s.id) AS order_count
       FROM settlements s JOIN vendors v ON v.id = s.vendor_id
       ORDER BY s.created_at DESC LIMIT 300`,
    ),
    db.query(
      `SELECT COALESCE(SUM(amount_minor) FILTER (WHERE status = 'pending_approval'), 0) AS pending_approval,
              COALESCE(SUM(amount_minor) FILTER (WHERE status = 'approved'), 0) AS approved,
              COALESCE(SUM(amount_minor) FILTER (WHERE status = 'paid'), 0) AS paid,
              COALESCE(SUM(amount_minor) FILTER (WHERE status = 'processing'), 0) AS processing
       FROM settlements`,
    ),
    getSettings(db),
  ]);
  return jsonOk({
    settlements: rows.rows.map((s) => ({
      id: s.id,
      vendorId: s.vendor_id,
      vendorName: s.business_name,
      vendorEmail: s.vendor_email,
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
      requestedBy: s.requested_by,
      approvedBy: s.approved_by,
      approvedAt: s.approved_at ? new Date(s.approved_at).toISOString() : null,
      paidAt: s.paid_at ? new Date(s.paid_at).toISOString() : null,
      failedAt: s.failed_at ? new Date(s.failed_at).toISOString() : null,
      createdAt: new Date(s.created_at).toISOString(),
      orderCount: Number(s.order_count || 0),
    })),
    totals: {
      pendingApprovalMinor: Number(counts.rows[0]?.pending_approval ?? 0),
      approvedMinor: Number(counts.rows[0]?.approved ?? 0),
      processingMinor: Number(counts.rows[0]?.processing ?? 0),
      paidMinor: Number(counts.rows[0]?.paid ?? 0),
    },
    settlementMode: settings.commerce.settlementMode,
  });
}, { csrf: false });

/** POST /api/admin/settlements { action: "create"|"approve"|"mark_paid"|"mark_failed"|"cancel", ... } */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = (await readJson(req)) as SettlementInput & { action?: string; id?: string; vendorId?: string; reference?: string; note?: string; reason?: string };
  const action = String(body.action || "");
  const db = await getDb();

  if (action === "create") {
    const res = await requestSettlement(db, String(body.vendorId || ""), { type: "admin", id: admin.id, email: admin.email, name: admin.name });
    return jsonOk({ settlement: res, message: res.message }, 201);
  }
  const id = String(body.id || "");
  if (!id) throw new ApiError(400, "Settlement id is required.");

  if (action === "approve") return jsonOk({ ...(await approveSettlement(db, id, admin)) });
  if (action === "mark_paid") return jsonOk({ ...(await markSettlementPaid(db, id, { reference: body.reference, note: body.note }, admin)) });
  if (action === "mark_failed") return jsonOk({ ...(await markSettlementFailed(db, id, String(body.reason || ""), admin)) });
  if (action === "cancel") return jsonOk({ ...(await cancelSettlement(db, id, admin)) });
  throw new ApiError(400, "Unknown settlement action.");
});

void audit;
