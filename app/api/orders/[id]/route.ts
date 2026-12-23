import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getGuestCartToken } from "@/lib/server/cart";
import { getOrderDetail, rememberGuestOrder } from "@/lib/server/orders";
import { startPaymentForOrder } from "@/lib/server/payments";
import { isEmail, passwordProblem } from "@/lib/shared";

/**
 * Load an order only if the requester is entitled to see it:
 *  - signed-in customer who owns the order, or
 *  - guest buyer holding the signed guest-order cookie (for unpaid/paid guest orders).
 */
async function loadAccessibleOrder(orderId: string) {
  const db = await getDb();
  const order = await getOrderDetail(db, orderId);
  if (!order) throw new ApiError(404, "Order not found.");
  const customer = await getCurrentCustomer();
  if (customer) {
    if (order.customerId !== customer.id) throw new ApiError(403, "You can only view your own orders.");
    return { db, order, isGuest: false };
  }
  const { guestCanAccessOrder } = await import("@/lib/server/orders");
  const allowed = await guestCanAccessOrder(order.id);
  if (!allowed) throw new ApiError(401, "Please sign in to view this order.");
  return { db, order, isGuest: true };
}

/** GET /api/orders/[id] — order detail for its owner. */
export const GET = route(async (_req, ctx) => {
  const { id } = await ctx.params;
  const { order } = await loadAccessibleOrder(String(id));
  return jsonOk({ order });
}, { csrf: false });

/**
 * POST /api/orders/[id] — retry / resume payment for an unpaid order.
 * Re-reserves stock (if it was released) and starts a fresh Paystack (or mock) transaction.
 */
export const POST = route(async (req, ctx) => {
  const { id } = await ctx.params;
  const { db, order, isGuest } = await loadAccessibleOrder(String(id));
  if (!["pending_payment", "payment_failed"].includes(order.status)) throw new ApiError(409, "This order is not awaiting payment.");
  if (order.stockState !== "reserved" && order.status === "pending_payment") throw new ApiError(409, "This order has expired. Please place a new order.");
  const body = await readJson(req).catch(() => ({}) as Record<string, unknown>);
  if (isGuest && order.customerId) {
    // Guests retrying payment must confirm the email on the order (prevents link sharing abuse).
    const email = String((body as any).email || "").trim().toLowerCase();
    if (email && email !== order.email.toLowerCase()) throw new ApiError(403, "Email does not match this order.");
    if (email !== order.email.toLowerCase()) throw new ApiError(400, "Please enter the email address used for this order.");
    await rememberGuestOrder(order.id);
  }
  try {
    const payment = await startPaymentForOrder(db, order.id, { email: order.email, customerName: order.customer?.name, appUrl: getOrigin(req) });
    return jsonOk({ payment, orderNumber: order.orderNumber });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, "We could not start a new payment. Please try again.");
  }
});
