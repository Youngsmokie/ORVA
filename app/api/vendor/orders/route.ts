import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireVendor } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/** GET /api/vendor/orders?status=&q= — paid orders containing the vendor's items. */
export const GET = route(async (req) => {
  const vendor = await requireVendor();
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["vf.vendor_id = $1", "o.payment_status IN ('paid','partially_refunded')", "o.status NOT IN ('cancelled','refunded','pending_payment','payment_failed')"];
  const params: any[] = [vendor.id];
  if (sp.get("status") && ["pending", "processing", "shipped", "delivered", "cancelled"].includes(sp.get("status")!)) {
    params.push(sp.get("status"));
    where.push(`vf.status = $${params.length}`);
  }
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 60).replace(/[%_]/g, "")}%`);
    where.push(`(o.order_number ILIKE $${params.length} OR cu.first_name ILIKE $${params.length} OR cu.last_name ILIKE $${params.length})`);
  }
  const rows = await db.query(
    `SELECT vf.id AS fulfilment_id, vf.status AS fulfilment_status, vf.items_subtotal_minor, vf.vendor_earn_minor, vf.commission_minor,
            vf.courier, vf.tracking_number, vf.shipped_at, vf.delivered_at,
            o.id AS order_id, o.order_number, o.status AS order_status, o.payment_status, o.placed_at, o.paid_at,
            cu.first_name, cu.last_name, o.delivery_address, o.fulfilment_type, o.phone,
            (SELECT string_agg(oi.product_name || ' ×' || oi.quantity, ', ') FROM order_items oi WHERE oi.order_id = o.id AND oi.vendor_id = $1) AS items_summary
     FROM vendor_fulfillments vf JOIN orders o ON o.id = vf.order_id JOIN customers cu ON cu.id = o.customer_id
     WHERE ${where.join(" AND ")} ORDER BY o.paid_at DESC NULLS LAST, o.placed_at DESC LIMIT 200`,
    params,
  );
  return jsonOk({
    orders: rows.rows.map((o) => ({
      fulfilmentId: o.fulfilment_id,
      fulfilmentStatus: o.fulfilment_status,
      itemsSubtotalMinor: Number(o.items_subtotal_minor),
      vendorEarnMinor: Number(o.vendor_earn_minor),
      commissionMinor: Number(o.commission_minor),
      courier: o.courier,
      trackingNumber: o.tracking_number,
      orderId: o.order_id,
      orderNumber: o.order_number,
      orderStatus: o.order_status,
      paymentStatus: o.payment_status,
      placedAt: new Date(o.placed_at).toISOString(),
      paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
      customerName: `${o.first_name} ${o.last_name}`.trim(),
      address: o.delivery_address,
      fulfilmentType: o.fulfilment_type,
      phone: o.phone,
      itemsSummary: o.items_summary || "",
    })),
  });
}, { csrf: false });
