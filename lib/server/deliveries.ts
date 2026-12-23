import "server-only";
import type { Db, Queryable } from "./db";
import { ApiError } from "./http";
import { newId } from "./crypto";
import { audit } from "./auth";
import { changeOrderStatus } from "./orders";
import { addOrderHistory } from "./order-stock";
import { notify, broadcast } from "./notify";
import { str, formatMoney } from "../shared";

export type DeliveryStatus = "unassigned" | "assigned" | "picked_up" | "in_transit" | "delivered" | "failed" | "cancelled";

export const DELIVERY_NEXT: Record<string, DeliveryStatus[]> = {
  unassigned: ["assigned", "cancelled"],
  assigned: ["picked_up", "failed", "cancelled"],
  picked_up: ["in_transit", "delivered", "failed"],
  in_transit: ["delivered", "failed"],
  delivered: [],
  failed: [],
  cancelled: [],
};

const DELIVERY_STATUS_LABEL: Record<string, string> = {
  unassigned: "Unassigned",
  assigned: "Rider assigned",
  picked_up: "Picked up",
  in_transit: "In transit",
  delivered: "Delivered",
  failed: "Delivery failed",
  cancelled: "Cancelled",
};

function cleanPhone(v: unknown): string {
  return str(v, 40);
}

/** Create the logistics record for an order if it does not exist yet (idempotent). */
export async function ensureDeliveryForOrder(q: Queryable, orderId: string, actor?: { type: string; id?: string }): Promise<any> {
  const existing = await q.query("SELECT * FROM deliveries WHERE order_id = $1", [orderId]);
  if (existing.rows[0]) return existing.rows[0];
  const o = (await q.query("SELECT * FROM orders WHERE id = $1", [orderId])).rows[0];
  if (!o) throw new ApiError(404, "Order not found.");
  if (!o.paid_at) throw new ApiError(409, "A delivery can only be booked after the order is paid.");
  if (["cancelled", "refunded"].includes(o.status)) throw new ApiError(409, "This order is cancelled or refunded and cannot be delivered.");
  const addr = (o.delivery_address && typeof o.delivery_address === "object" ? o.delivery_address : {}) as Record<string, any>;
  const addressText = [addr.line1, addr.line2, addr.city, addr.region].filter(Boolean).join(", ").slice(0, 500) || null;
  const type = o.fulfilment_type === "pickup" ? "pickup" : "delivery";
  const id = newId("dlv");
  await q.query(
    `INSERT INTO deliveries (id, order_id, status, delivery_type, recipient_name, recipient_phone, address_text, region, created_by)
     VALUES ($1,$2,'unassigned',$3,$4,$5,$6,$7,$8) ON CONFLICT (order_id) DO NOTHING`,
    [id, orderId, type, str(addr.fullName || addr.name, 160) || null, cleanPhone(addr.phone), addressText, str(addr.region, 80) || null, actor ? `${actor.type}:${actor.id || "system"}` : "system"],
  );
  const row = (await q.query("SELECT * FROM deliveries WHERE order_id = $1", [orderId])).rows[0];
  if (row) {
    await q.query("INSERT INTO delivery_events (id, delivery_id, status, note, actor_type, actor_id) VALUES ($1,$2,'created',$3,$4,$5)", [
      newId("dev"), row.id, `Delivery record created for order ${o.order_number}.`, actor?.type || "system", actor?.id || null,
    ]);
  }
  return row;
}

export async function assignRiderToDelivery(
  db: Db,
  orderId: string,
  riderId: string | null,
  actor: { id: string; email?: string },
  note?: string,
): Promise<{ message: string }> {
  return db.tx(async (q) => {
    const delivery = await ensureDeliveryForOrder(q, orderId, { type: "admin", id: actor.id });
    if (["delivered", "failed", "cancelled"].includes(delivery.status)) throw new ApiError(409, `This delivery is already ${DELIVERY_STATUS_LABEL[delivery.status] || delivery.status} and can no longer be reassigned.`);
    const previousRider = delivery.rider_id as string | null;
    if (!riderId) {
      if (!previousRider) throw new ApiError(409, "No rider is currently assigned.");
      await q.query("UPDATE deliveries SET rider_id = NULL, status = 'unassigned', assigned_at = NULL, updated_at = now() WHERE id = $1", [delivery.id]);
      await q.query("INSERT INTO delivery_events (id, delivery_id, status, note, actor_type, actor_id) VALUES ($1,$2,'unassigned',$3,'admin',$4)", [newId("dev"), delivery.id, str(note, 300) || "Rider unassigned.", actor.id]);
      await audit(q, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: "delivery.rider_unassigned", entityType: "delivery", entityId: delivery.id, metadata: { orderId, previousRider } });
      return { message: "Rider unassigned from this delivery." };
    }
    const rider = (await q.query("SELECT * FROM riders WHERE id = $1", [riderId])).rows[0];
    if (!rider) throw new ApiError(404, "Rider not found.");
    if (rider.status !== "active") throw new ApiError(409, "This rider is not active and cannot be assigned.");
    if (["picked_up", "in_transit"].includes(delivery.status)) throw new ApiError(409, "This delivery is already in progress. Reassigning is not allowed after pickup.");
    await q.query("UPDATE deliveries SET rider_id = $1, status = 'assigned', assigned_at = now(), updated_at = now() WHERE id = $2", [riderId, delivery.id]);
    await q.query("INSERT INTO delivery_events (id, delivery_id, status, note, actor_type, actor_id) VALUES ($1,$2,'assigned',$3,'admin',$4)", [
      newId("dev"), delivery.id, `Rider ${rider.name} (${rider.phone}) assigned.`, actor.id,
    ]);
    await audit(q, { actorType: "admin", actorId: actor.id, actorEmail: actor.email, action: previousRider ? "delivery.rider_reassigned" : "delivery.rider_assigned", entityType: "delivery", entityId: delivery.id, metadata: { orderId, riderId, riderName: rider.name } });
    return { message: `${rider.name} assigned to this delivery.` };
  });
}

export async function updateDeliveryStatus(
  db: Db,
  deliveryId: string,
  input: { status: string; note?: string; reason?: string },
  actor: { type: "admin" | "rider"; id?: string; email?: string },
): Promise<{ status: string; message: string }> {
  const target = String(input.status || "");
  const note = str(input.note, 400);
  const reason = str(input.reason, 400);
  const info = await db.tx(async (q) => {
    const dRes = await q.query("SELECT * FROM deliveries WHERE id = $1 FOR UPDATE", [deliveryId]);
    const d = dRes.rows[0];
    if (!d) throw new ApiError(404, "Delivery not found.");
    const allowed = DELIVERY_NEXT[d.status] || [];
    if (!allowed.includes(target as DeliveryStatus)) {
      throw new ApiError(409, `Cannot move a delivery from "${DELIVERY_STATUS_LABEL[d.status] || d.status}" to "${DELIVERY_STATUS_LABEL[target] || target}".`);
    }
    if (["picked_up", "in_transit", "delivered"].includes(target) && !d.rider_id) {
      throw new ApiError(409, "Assign a rider before marking this delivery as picked up, in transit or delivered.");
    }
    if (target === "failed" && !reason) throw new ApiError(400, "Please give a reason when marking a delivery as failed.");

    const sets = ["status = $2", "updated_at = now()"];
    const params: any[] = [deliveryId, target];
    if (target === "picked_up") sets.push("picked_up_at = COALESCE(picked_up_at, now())");
    if (target === "delivered") sets.push("delivered_at = now()");
    if (target === "failed") {
      params.push(reason);
      sets.push(`failure_reason = $${params.length}`, "failed_at = now()");
    }
    if (note) {
      params.push(note);
      sets.push(`notes = COALESCE(notes, '') || ${params.length > 1 ? `E'\\n' || $${params.length}` : `$${params.length}`}`);
    }
    await q.query(`UPDATE deliveries SET ${sets.join(", ")} WHERE id = $1`, params);
    const eventNote = [note, reason ? `Reason: ${reason}` : ""].filter(Boolean).join(" ") || null;
    await q.query("INSERT INTO delivery_events (id, delivery_id, status, note, actor_type, actor_id) VALUES ($1,$2,$3,$4,$5,$6)", [
      newId("dev"), deliveryId, target, eventNote, actor.type, actor.id || null,
    ]);
    await audit(q, {
      actorType: actor.type, actorId: actor.id || null, actorEmail: actor.email, action: `delivery.${target}`, entityType: "delivery", entityId: deliveryId,
      metadata: { orderId: d.order_id, status: target, note: eventNote },
    });
    return { orderId: d.order_id as string, prevStatus: d.status as string, status: target };
  });

  // Keep the order status aligned with the logistics milestones.
  let message = `Delivery marked "${DELIVERY_STATUS_LABEL[target] || target}".`;
  let orderStatus: string | null = null;
  try {
    const o = (await db.query("SELECT id, status, payment_status, order_number, customer_id FROM orders WHERE id = $1", [info.orderId])).rows[0];
    if (o) {
      if (target === "picked_up" || target === "in_transit") {
        if (["paid", "processing"].includes(o.status)) {
          await changeOrderStatus(db, o.id, { status: "shipped", note: `Rider delivery update: ${DELIVERY_STATUS_LABEL[target]}.`, actorType: "admin", actorId: actor.id || "rider", actorEmail: actor.email });
          orderStatus = "shipped";
        }
      } else if (target === "delivered") {
        if (["paid", "processing", "shipped"].includes(o.status)) {
          await changeOrderStatus(db, o.id, { status: "delivered", note: "Rider confirmed delivery.", actorType: "admin", actorId: actor.id || "rider", actorEmail: actor.email });
          orderStatus = "delivered";
        }
        await notify(db, { audience: "customer", recipientId: o.customer_id, type: "delivery_delivered", title: `Order ${o.order_number} delivered`, body: "Your ORVA order was delivered. We hope you love it.", link: `/account/orders/${o.id}` }).catch(() => undefined);
      } else if (target === "failed") {
        await addOrderHistory(db, o.id, "delivery_failed", `Delivery attempt failed: ${reason}`, actor.type, actor.id);
        await notify(db, { audience: "customer", recipientId: o.customer_id, type: "delivery_failed", title: `Delivery update for order ${o.order_number}`, body: `Our rider could not complete delivery: ${reason}. Our team will contact you to rearrange.`, link: `/account/orders/${o.id}` }).catch(() => undefined);
      }
    }
  } catch (err) {
    message += ` Note: the order status could not be updated automatically (${err instanceof Error ? err.message : "unknown error"}).`;
  }
  await broadcast("orders", { orderId: info.orderId, deliveryStatus: target, orderStatus }).catch(() => undefined);
  return { status: target, message };
}

export async function riderDeliveries(q: Queryable, riderId: string) {
  const rows = await q.query(
    `SELECT d.*, o.order_number, o.status AS order_status, o.payment_status, o.total_minor, o.fulfilment_type
     FROM deliveries d JOIN orders o ON o.id = d.order_id
     WHERE d.rider_id = $1 ORDER BY (d.status IN ('delivered','failed','cancelled')) ASC, d.assigned_at DESC NULLS LAST, d.created_at DESC LIMIT 100`,
    [riderId],
  );
  return rows.rows.map((d) => ({
    id: d.id,
    orderId: d.order_id,
    orderNumber: d.order_number,
    orderStatus: d.order_status,
    orderTotalMinor: Number(d.total_minor),
    orderTotalLabel: formatMoney(Number(d.total_minor)),
    status: d.status,
    deliveryType: d.delivery_type,
    recipientName: d.recipient_name,
    recipientPhone: d.recipient_phone,
    addressText: d.address_text,
    region: d.region,
    notes: d.notes,
    assignedAt: d.assigned_at ? new Date(d.assigned_at).toISOString() : null,
    pickedUpAt: d.picked_up_at ? new Date(d.picked_up_at).toISOString() : null,
    deliveredAt: d.delivered_at ? new Date(d.delivered_at).toISOString() : null,
    failureReason: d.failure_reason,
    createdAt: new Date(d.created_at).toISOString(),
  }));
}
