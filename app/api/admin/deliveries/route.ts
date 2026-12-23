import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { assignRiderToDelivery, ensureDeliveryForOrder, updateDeliveryStatus } from "@/lib/server/deliveries";

export const dynamic = "force-dynamic";

/** GET /api/admin/deliveries — logistics board: deliveries, history and orders that are ready to book. */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const [deliveries, events, readyOrders, counts] = await Promise.all([
    db.query(
      `SELECT d.*, o.order_number, o.status AS order_status, o.payment_status, o.total_minor, o.fulfilment_type,
              r.name AS rider_name, r.phone AS rider_phone, r.vehicle AS rider_vehicle
       FROM deliveries d
       JOIN orders o ON o.id = d.order_id
       LEFT JOIN riders r ON r.id = d.rider_id
       ORDER BY CASE d.status WHEN 'in_transit' THEN 0 WHEN 'picked_up' THEN 1 WHEN 'assigned' THEN 2 WHEN 'unassigned' THEN 3 ELSE 4 END, d.created_at DESC
       LIMIT 300`,
    ),
    db.query(
      `SELECT e.id, e.delivery_id, e.status, e.note, e.actor_type, e.actor_id, e.created_at, a.name AS actor_name
       FROM delivery_events e LEFT JOIN admins a ON a.id = e.actor_id
       ORDER BY e.created_at DESC LIMIT 600`,
    ),
    db.query(
      `SELECT o.id, o.order_number, o.status, o.payment_status, o.total_minor, o.fulfilment_type, o.placed_at, o.paid_at,
              o.delivery_address, o.customer_id, o.email
       FROM orders o
       WHERE o.paid_at IS NOT NULL AND o.payment_status = 'paid' AND o.status NOT IN ('cancelled','refunded','completed')
         AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.order_id = o.id)
       ORDER BY o.paid_at DESC LIMIT 100`,
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE status = 'unassigned')::int AS unassigned,
              count(*) FILTER (WHERE status IN ('assigned','picked_up','in_transit'))::int AS active,
              count(*) FILTER (WHERE status = 'delivered')::int AS delivered,
              count(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM deliveries`,
    ),
  ]);
  const eventsByDelivery: Record<string, any[]> = {};
  for (const e of events.rows) {
    (eventsByDelivery[e.delivery_id] ||= []).push({
      id: e.id,
      status: e.status,
      note: e.note || "",
      actorType: e.actor_type,
      actorName: e.actor_name || (e.actor_type === "rider" ? "Rider" : e.actor_type),
      createdAt: new Date(e.created_at).toISOString(),
    });
  }
  return jsonOk({
    deliveries: deliveries.rows.map((d) => ({
      id: d.id,
      orderId: d.order_id,
      orderNumber: d.order_number,
      orderStatus: d.order_status,
      orderPaymentStatus: d.payment_status,
      orderTotalMinor: Number(d.total_minor),
      fulfilmentType: d.fulfilment_type,
      status: d.status,
      deliveryType: d.delivery_type,
      recipientName: d.recipient_name || "",
      recipientPhone: d.recipient_phone || "",
      addressText: d.address_text || "",
      region: d.region || "",
      notes: d.notes || "",
      riderId: d.rider_id,
      riderName: d.rider_name || "",
      riderPhone: d.rider_phone || "",
      riderVehicle: d.rider_vehicle || "",
      assignedAt: d.assigned_at ? new Date(d.assigned_at).toISOString() : null,
      pickedUpAt: d.picked_up_at ? new Date(d.picked_up_at).toISOString() : null,
      deliveredAt: d.delivered_at ? new Date(d.delivered_at).toISOString() : null,
      failedAt: d.failed_at ? new Date(d.failed_at).toISOString() : null,
      failureReason: d.failure_reason || "",
      createdAt: new Date(d.created_at).toISOString(),
      events: eventsByDelivery[d.id] || [],
    })),
    readyOrders: readyOrders.rows.map((o) => {
      const addr = (o.delivery_address && typeof o.delivery_address === "object" ? o.delivery_address : {}) as Record<string, any>;
      return {
        id: o.id,
        orderNumber: o.order_number,
        status: o.status,
        totalMinor: Number(o.total_minor),
        fulfilmentType: o.fulfilment_type,
        paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null,
        recipientName: addr.fullName || addr.name || "",
        recipientPhone: addr.phone || "",
        addressText: [addr.line1, addr.line2, addr.city, addr.region].filter(Boolean).join(", "),
        region: addr.region || "",
      };
    }),
    counts: {
      unassigned: Number(counts.rows[0]?.unassigned ?? 0),
      active: Number(counts.rows[0]?.active ?? 0),
      delivered: Number(counts.rows[0]?.delivered ?? 0),
      failed: Number(counts.rows[0]?.failed ?? 0),
      readyToBook: readyOrders.rows.length,
    },
  });
}, { csrf: false });

/** POST /api/admin/deliveries { action: "create"|"assign"|"status", ... } */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin", "support"]);
  const body = await readJson(req);
  const action = String(body.action || "");
  const db = await getDb();

  if (action === "create") {
    const orderId = String(body.orderId || "");
    if (!orderId) throw new ApiError(400, "orderId is required.");
    const delivery = await db.tx((q) => ensureDeliveryForOrder(q, orderId, { type: "admin", id: admin.id }));
    await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "delivery.created", entityType: "delivery", entityId: delivery.id, metadata: { orderId } });
    return jsonOk({ deliveryId: delivery.id, message: "Delivery record created. Assign a rider next." }, 201);
  }

  if (action === "assign") {
    const orderId = String(body.orderId || "");
    if (!orderId) throw new ApiError(400, "orderId is required.");
    const riderId = body.riderId ? String(body.riderId) : null;
    const res = await assignRiderToDelivery(db, orderId, riderId, { id: admin.id, email: admin.email }, body.note ? String(body.note) : undefined);
    return jsonOk(res);
  }

  if (action === "status") {
    if (!["super_admin", "admin"].includes(admin.role)) throw new ApiError(403, "Only administrators can change delivery status.");
    const deliveryId = String(body.deliveryId || "");
    if (!deliveryId) throw new ApiError(400, "deliveryId is required.");
    const res = await updateDeliveryStatus(db, deliveryId, { status: String(body.status || ""), note: body.note ? String(body.note) : undefined, reason: body.reason ? String(body.reason) : undefined }, { type: "admin", id: admin.id, email: admin.email });
    return jsonOk(res);
  }

  throw new ApiError(400, "Unknown delivery action.");
});
