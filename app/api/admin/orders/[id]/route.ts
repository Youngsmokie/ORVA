import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { changeOrderStatus, getOrderDetail } from "@/lib/server/orders";
import { createRefund, expireStaleOrders, reconcileRefund } from "@/lib/server/payments";
import { broadcast } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

async function detailWithAllocations(orderId: string) {
  const db = await getDb();
  const detail = await getOrderDetail(db, orderId);
  if (!detail) throw new ApiError(404, "Order not found.");
  const [allocations, webhooks] = await Promise.all([
    db.query(
      `SELECT pa.id, pa.payment_id, pa.vendor_id, pa.amount_minor, pa.beneficiary_type, pa.basis, pa.status,
              pa.paystack_subaccount_code, pa.created_at, v.business_name AS vendor_name, p.reference, p.mode AS payment_mode,
              COALESCE(cr.commission_minor, 0)::int AS commission_minor,
              (SELECT COALESCE(SUM(cr2.commission_minor), 0)::int FROM commission_records cr2 WHERE cr2.payment_id = pa.payment_id) AS payment_commission_minor
       FROM payment_allocations pa
       JOIN payments p ON p.id = pa.payment_id
       LEFT JOIN vendors v ON v.id = pa.vendor_id
       LEFT JOIN (
         SELECT payment_id, vendor_id, SUM(commission_minor)::int AS commission_minor
         FROM commission_records GROUP BY payment_id, vendor_id
       ) cr ON cr.payment_id = pa.payment_id AND cr.vendor_id = pa.vendor_id
       WHERE pa.order_id = $1 ORDER BY pa.created_at ASC`,
      [orderId],
    ),
    // webhook_events carries the raw Paystack payload (no order_id column): match on the
    // metadata order id or the payment reference used for this order.
    db.query(
      `SELECT w.id, w.event_type, w.status, w.error, w.processed_at, w.created_at
       FROM webhook_events w
       WHERE (w.payload->'data'->'metadata'->>'order_id') = $1
          OR (w.payload->'data'->>'reference') IN (SELECT reference FROM payments WHERE order_id = $1)
       ORDER BY w.created_at DESC LIMIT 20`,
      [orderId],
    ),
  ]);
  return {
    order: detail,
    allocations: allocations.rows.map((a) => {
      const isOrva = a.beneficiary_type === "orva";
      const amountMinor = Number(a.amount_minor);
      return {
        id: a.id,
        paymentId: a.payment_id,
        vendorId: a.vendor_id,
        vendorName: isOrva ? "ORVA (commission & own stock)" : a.vendor_name || "Vendor",
        beneficiary: a.beneficiary_type,
        basis: a.basis,
        amountMinor,
        // Commission retained on the vendor's share; the ORVA row reports total commission on the payment.
        commissionMinor: isOrva ? Number(a.payment_commission_minor) : Number(a.commission_minor),
        orvaEarnMinor: isOrva ? amountMinor : 0,
        status: a.status,
        // Refunds reverse whole allocation rows (status='reversed'); the reversed amount equals the allocation.
        reversedMinor: a.status === "reversed" ? amountMinor : 0,
        subaccountCode: a.paystack_subaccount_code,
        isMock: a.payment_mode === "mock" || a.status === "simulated",
        reference: a.reference,
        createdAt: new Date(a.created_at).toISOString(),
      };
    }),
    webhooks: webhooks.rows.map((w) => ({ id: w.id, eventType: w.event_type, status: w.status, error: w.error, processedAt: w.processed_at ? new Date(w.processed_at).toISOString() : null, createdAt: new Date(w.created_at).toISOString() })),
  };
}

/** GET /api/admin/orders/[id] */
export const GET = route(async (_req, ctx) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const { id } = await ctx.params;
  return jsonOk(await detailWithAllocations(String(id)));
}, { csrf: false });

/** PATCH /api/admin/orders/[id] { action: "status"|"refund"|"reconcile_refund", ... } */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const orderId = String(id);
  const db = await getDb();
  const body = await readJson(req);
  const action = String(body.action || "status");

  if (action === "status") {
    await expireStaleOrders(db, 10).catch(() => 0);
    const res = await changeOrderStatus(db, orderId, { status: String(body.status || ""), note: body.note, actorType: "admin", actorId: admin.id, actorEmail: admin.email });
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "order.status_changed", entityType: "order", entityId: orderId, metadata: { status: body.status, note: body.note || null } });
    await broadcast("orders", { orderId, status: res.status });
    return jsonOk({ ...res, ...(await detailWithAllocations(orderId)) });
  }

  if (action === "refund") {
    const amountMinor = body.amountMinor !== undefined ? Math.round(Number(body.amountMinor)) : Math.round(Number(body.amount || 0) * 100);
    const res = await createRefund(db, { orderId, amountMinor, reason: String(body.reason || ""), restock: body.restock !== false, adminId: admin.id, adminEmail: admin.email });
    await broadcast("orders", { orderId, refund: true });
    return jsonOk({ refund: res, message: res.message, ...(await detailWithAllocations(orderId)) });
  }

  if (action === "reconcile_refund") {
    const res = await reconcileRefund(db, String(body.refundId || ""));
    return jsonOk({ ...res, ...(await detailWithAllocations(orderId)) });
  }

  throw new ApiError(400, "Unknown order action.");
});
