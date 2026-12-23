import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireVendor } from "@/lib/server/auth";
import { getOrderDetail, vendorUpdateFulfilment } from "@/lib/server/orders";

export const dynamic = "force-dynamic";

async function loadVendorOrder(id: string) {
  const vendor = await requireVendor();
  const db = await getDb();
  const fulf = (await db.query("SELECT * FROM vendor_fulfillments WHERE order_id = $1 AND vendor_id = $2", [id, vendor.id])).rows[0];
  if (!fulf) throw new ApiError(404, "Order not found for your store.");
  const detail = await getOrderDetail(db, id);
  if (!detail) throw new ApiError(404, "Order not found.");
  const order = (await db.query("SELECT payment_status, status FROM orders WHERE id = $1", [id])).rows[0];
  if (!["paid", "partially_refunded"].includes(order.payment_status)) throw new ApiError(404, "Order not found for your store.");
  return {
    vendor,
    db,
    order: {
      ...detail,
      items: detail.items.filter((i: any) => i.vendorId === vendor.id).map((i: any) => ({ ...i, commissionRate: undefined, commissionMinor: undefined, orvaEarnMinor: undefined })),
      fulfilments: detail.fulfilments.filter((f: any) => f.vendorId === vendor.id),
      customer: detail.customer ? { name: detail.customer.name, phone: detail.customer.phone, email: undefined } : undefined,
    },
  };
}

/** GET /api/vendor/orders/[id] — vendor-scoped view of an order. */
export const GET = route(async (_req, ctx) => {
  const { id } = await ctx.params;
  const { order } = await loadVendorOrder(String(id));
  return jsonOk({ order });
}, { csrf: false });

/** PATCH /api/vendor/orders/[id] { status, courier?, trackingNumber?, note? } */
export const PATCH = route(async (req, ctx) => {
  const { id } = await ctx.params;
  const { vendor, db } = await loadVendorOrder(String(id));
  const body = await readJson(req);
  const result = await vendorUpdateFulfilment(db, String(id), vendor.id, {
    status: String(body.status || ""),
    courier: body.courier,
    trackingNumber: body.trackingNumber,
    note: body.note,
    actorId: vendor.id,
    actorEmail: vendor.email,
  });
  const { order } = await loadVendorOrder(String(id));
  return jsonOk({ ...result, order });
});
