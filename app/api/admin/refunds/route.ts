import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { reconcileRefund } from "@/lib/server/payments";

export const dynamic = "force-dynamic";

/** GET /api/admin/refunds — every refund request with order + payment context. */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const rows = await db.query(
    `SELECT r.id, r.order_id, r.amount_minor, r.reason, r.status, r.restock, r.requested_by, r.paystack_refund_id, r.paystack_response, r.error,
            r.processed_at, r.created_at, o.order_number, o.payment_status, o.total_minor, o.amount_paid_minor, o.amount_refunded_minor,
            p.reference, p.provider, p.mode, cu.first_name, cu.last_name
     FROM refunds r JOIN orders o ON o.id = r.order_id JOIN payments p ON p.id = r.payment_id LEFT JOIN customers cu ON cu.id = o.customer_id
     ORDER BY r.created_at DESC LIMIT 200`,
  );
  const parseJson = (v: any) => {
    if (v === null || v === undefined) return null;
    if (typeof v === "string") { try { return JSON.parse(v); } catch { return v; } }
    return v;
  };
  return jsonOk({
    refunds: rows.rows.map((r) => {
      const providerResponse = parseJson(r.paystack_response);
      const providerStatus = providerResponse && typeof providerResponse === "object" ? (providerResponse as any).status : null;
      return {
        id: r.id,
        orderId: r.order_id,
        orderNumber: r.order_number,
        amountMinor: Number(r.amount_minor),
        reason: r.reason,
        status: r.status,
        restock: Boolean(r.restock),
        requestedBy: r.requested_by,
        paystackRefundId: r.paystack_refund_id,
        paystackRefundStatus: providerStatus ? String(providerStatus) : r.status,
        providerResponse,
        error: r.error || null,
        processedAt: r.processed_at ? new Date(r.processed_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
        orderPaymentStatus: r.payment_status,
        orderTotalMinor: Number(r.total_minor),
        orderPaidMinor: Number(r.amount_paid_minor),
        orderRefundedMinor: Number(r.amount_refunded_minor),
        reference: r.reference,
        provider: r.provider,
        mode: r.mode,
        customerName: `${r.first_name || ""} ${r.last_name || ""}`.trim(),
      };
    }),
  });
}, { csrf: false });

/** PATCH /api/admin/refunds { id, action: "reconcile" } — ask Paystack for the refund outcome. */
export const PATCH = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  if (body.action !== "reconcile") throw new ApiError(400, "Unknown refund action.");
  const refundId = String(body.id || "");
  const db = await getDb();
  const exists = await db.query("SELECT order_id FROM refunds WHERE id = $1", [refundId]);
  if (!exists.rows[0]) throw new ApiError(404, "Refund not found.");
  const res = await reconcileRefund(db, refundId);
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "refund.reconciled", entityType: "refund", entityId: refundId, metadata: { status: res.status } });
  return jsonOk(res);
});
