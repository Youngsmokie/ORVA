import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { getCurrentRider } from "@/lib/server/auth";
import { updateDeliveryStatus } from "@/lib/server/deliveries";

export const dynamic = "force-dynamic";

/** GET /api/rider/deliveries — deliveries assigned to the signed-in rider. */
export const GET = route(async () => {
  const rider = await getCurrentRider();
  if (!rider) throw new ApiError(401, "Sign in to the rider portal.");
  const db = await getDb();
  const rows = await db.query(
    `SELECT d.id, d.order_id, d.status, d.delivery_type, d.recipient_name, d.recipient_phone, d.address_text, d.region, d.notes,
            d.assigned_at, d.picked_up_at, d.delivered_at, d.failure_reason, d.created_at,
            o.order_number, o.status AS order_status, o.total_minor, o.payment_status
     FROM deliveries d JOIN orders o ON o.id = d.order_id
     WHERE d.rider_id = $1
     ORDER BY (d.status IN ('delivered','failed','cancelled')) ASC, d.assigned_at DESC NULLS LAST LIMIT 100`,
    [rider.id],
  );
  return jsonOk({
    rider: { id: rider.id, name: rider.name, phone: rider.phone, email: rider.email, vehicle: rider.vehicle, zone: rider.zone },
    deliveries: rows.rows.map((d) => ({
      id: d.id,
      orderId: d.order_id,
      orderNumber: d.order_number,
      orderStatus: d.order_status,
      status: d.status,
      deliveryType: d.delivery_type,
      recipientName: d.recipient_name || "",
      recipientPhone: d.recipient_phone || "",
      addressText: d.address_text || "",
      region: d.region || "",
      notes: d.notes || "",
      assignedAt: d.assigned_at ? new Date(d.assigned_at).toISOString() : null,
      pickedUpAt: d.picked_up_at ? new Date(d.picked_up_at).toISOString() : null,
      deliveredAt: d.delivered_at ? new Date(d.delivered_at).toISOString() : null,
      failureReason: d.failure_reason || "",
    })),
  });
}, { csrf: false });

/** POST /api/rider/deliveries { deliveryId, action: "picked_up"|"in_transit"|"delivered"|"failed", note?, reason? } */
export const POST = route(async (req) => {
  const rider = await getCurrentRider();
  if (!rider) throw new ApiError(401, "Sign in to the rider portal.");
  const body = await readJson(req);
  const deliveryId = String(body.deliveryId || "");
  const action = String(body.action || body.status || "");
  if (!deliveryId) throw new ApiError(400, "deliveryId is required.");
  if (!["picked_up", "in_transit", "delivered", "failed"].includes(action)) throw new ApiError(400, "Riders can only mark a delivery picked up, in transit, delivered or failed.");
  const db = await getDb();
  const delivery = (await db.query("SELECT id, rider_id, status FROM deliveries WHERE id = $1", [deliveryId])).rows[0];
  if (!delivery) throw new ApiError(404, "Delivery not found.");
  if (delivery.rider_id !== rider.id) throw new ApiError(403, "This delivery is not assigned to you.");
  const res = await updateDeliveryStatus(db, deliveryId, { status: action, note: body.note ? String(body.note) : undefined, reason: body.reason ? String(body.reason) : undefined }, { type: "rider", id: rider.id });
  return jsonOk(res);
});
