import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { rememberGuestOrder } from "@/lib/server/orders";
import { isEmail } from "@/lib/shared";

/**
 * POST /api/orders/lookup { orderNumber, email }
 * Order tracking lookup: returns the order id only when BOTH the order number and
 * the email used at checkout match. Grants guest access via the signed cookie so the
 * buyer can view the order (never returns order contents directly).
 */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const orderNumber = String(body.orderNumber || "").trim().toUpperCase().slice(0, 40);
  const email = String(body.email || "").trim().toLowerCase();
  if (!orderNumber || !isEmail(email)) throw new ApiError(400, "Enter your order number and the email address used at checkout.");
  const db = await getDb();
  const res = await db.query("SELECT id FROM orders WHERE upper(order_number) = $1 AND lower(email) = $2 LIMIT 1", [orderNumber, email]);
  if (!res.rows[0]) throw new ApiError(404, "We couldn't find an order with those details. Please check the order number and email address.");
  await rememberGuestOrder(res.rows[0].id);
  return jsonOk({ orderId: res.rows[0].id });
});
