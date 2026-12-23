import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { expireStaleOrders } from "@/lib/server/payments";

export const dynamic = "force-dynamic";

const ORDER_STATUSES = ["pending_payment", "payment_failed", "paid", "processing", "shipped", "delivered", "completed", "cancelled", "refunded", "partially_refunded"];

/** GET /api/admin/orders?q=&status=&paymentStatus=&from=&to= */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  await expireStaleOrders(db, 10).catch(() => 0);
  const sp = new URL(req.url).searchParams;
  const where = ["1=1"];
  const params: any[] = [];
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(o.order_number ILIKE $${params.length} OR o.email ILIKE $${params.length} OR cu.first_name ILIKE $${params.length} OR cu.last_name ILIKE $${params.length} OR cu.phone ILIKE $${params.length})`);
  }
  if (sp.get("status") && ORDER_STATUSES.includes(sp.get("status")!)) {
    params.push(sp.get("status")); where.push(`o.status = $${params.length}`);
  }
  if (sp.get("paymentStatus") && ["pending", "paid", "failed", "refunded", "partially_refunded", "unpaid"].includes(sp.get("paymentStatus")!)) {
    const ps = sp.get("paymentStatus")!;
    if (ps === "unpaid") where.push("o.payment_status IN ('pending','failed')");
    else { params.push(ps); where.push(`o.payment_status = $${params.length}`); }
  }
  if (sp.get("from") && /^\d{4}-\d{2}-\d{2}$/.test(sp.get("from")!)) {
    params.push(sp.get("from")); where.push(`o.placed_at >= ($${params.length}::date)::timestamptz`);
  }
  if (sp.get("to") && /^\d{4}-\d{2}-\d{2}$/.test(sp.get("to")!)) {
    params.push(sp.get("to")); where.push(`o.placed_at < (($${params.length}::date) + interval '1 day')::timestamptz`);
  }
  if (sp.get("vendorId")) {
    params.push(sp.get("vendorId")); where.push(`EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.vendor_id = $${params.length})`);
  }
  const rows = await db.query(
    `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_minor, o.subtotal_minor, o.delivery_fee_minor, o.tax_minor,
            o.amount_paid_minor, o.amount_refunded_minor, o.currency, o.fulfilment_type, o.placed_at, o.paid_at, o.email, o.phone,
            cu.first_name, cu.last_name, cu.is_guest,
            (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
            (SELECT COALESCE(SUM(oi.quantity),0)::int FROM order_items oi WHERE oi.order_id = o.id) AS unit_count,
            (SELECT count(*)::int FROM refunds r WHERE r.order_id = o.id) AS refund_count
     FROM orders o JOIN customers cu ON cu.id = o.customer_id
     WHERE ${where.join(" AND ")} ORDER BY o.placed_at DESC LIMIT 300`,
    params,
  );
  const counts = await db.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE status = 'pending_payment')::int AS pending_payment,
            count(*) FILTER (WHERE status = 'payment_failed')::int AS payment_failed,
            count(*) FILTER (WHERE status IN ('paid','processing'))::int AS to_fulfil,
            count(*) FILTER (WHERE status IN ('shipped','delivered'))::int AS in_transit,
            count(*) FILTER (WHERE status = 'completed')::int AS completed,
            count(*) FILTER (WHERE status IN ('cancelled'))::int AS cancelled,
            count(*) FILTER (WHERE status IN ('refunded','partially_refunded'))::int AS refunded
     FROM orders`,
  );
  const c = counts.rows[0] || {};
  return jsonOk({
    orders: rows.rows.map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      status: o.status,
      paymentStatus: o.payment_status,
      totalMinor: Number(o.total_minor),
      subtotalMinor: Number(o.subtotal_minor),
      deliveryFeeMinor: Number(o.delivery_fee_minor),
      taxMinor: Number(o.tax_minor),
      amountPaidMinor: Number(o.amount_paid_minor),
      amountRefundedMinor: Number(o.amount_refunded_minor),
      currency: o.currency,
      fulfilmentType: o.fulfilment_type,
      placedAt: new Date(o.placed_at).toISOString(),
      paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
      customerName: `${o.first_name} ${o.last_name}`.trim(),
      customerEmail: o.email,
      phone: o.phone,
      isGuest: Boolean(o.is_guest),
      itemCount: Number(o.item_count || 0),
      unitCount: Number(o.unit_count || 0),
      refundCount: Number(o.refund_count || 0),
    })),
    counts: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Number(v || 0)])),
  });
}, { csrf: false });
