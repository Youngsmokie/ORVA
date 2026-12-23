import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { guestCanAccessOrder } from "@/lib/server/orders";
import { verifyPaymentByReference } from "@/lib/server/payments";

/**
 * POST /api/payments/verify { reference }
 * Server-side verification with Paystack. The order is only marked paid here (or in the
 * webhook handler) after Paystack confirms a successful, amount-matching transaction.
 */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const reference = String(body.reference || "").trim();
  if (!reference) throw new ApiError(400, "Payment reference is required.");
  const db = await getDb();
  const pay = (await db.query("SELECT order_id FROM payments WHERE reference = $1", [reference])).rows[0];
  if (!pay) throw new ApiError(404, "Payment reference not found.");
  // Only the buyer may trigger verification from the browser.
  const customer = await getCurrentCustomer();
  let allowed = false;
  if (customer) {
    const owned = await db.query("SELECT 1 FROM orders WHERE id = $1 AND customer_id = $2", [pay.order_id, customer.id]);
    allowed = Boolean(owned.rows[0]);
  }
  if (!allowed) allowed = await guestCanAccessOrder(pay.order_id);
  if (!allowed) throw new ApiError(403, "You are not allowed to verify this payment.");

  const result = await verifyPaymentByReference(db, reference);
  return jsonOk({ result });
});
