import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { guestCanAccessOrder } from "@/lib/server/orders";
import { completeMockPayment } from "@/lib/server/payments";
import { getPaymentMode } from "@/lib/server/settings";

/**
 * POST /api/payments/mock { reference, outcome: "success" | "failed" }
 * LOCAL MOCK MODE ONLY. Settles payments whose provider is "mock". Always rejected for
 * real Paystack payments — those can only be settled through server-side verification.
 */
export const POST = route(async (req) => {
  if (getPaymentMode().mode !== "mock") throw new ApiError(403, "Mock payments are disabled.");
  const body = await readJson(req);
  const reference = String(body.reference || "").trim();
  const outcome = body.outcome === "failed" ? "failed" : "success";
  const db = await getDb();
  const pay = (await db.query("SELECT order_id, provider, status FROM payments WHERE reference = $1", [reference])).rows[0];
  if (!pay) throw new ApiError(404, "Payment reference not found.");
  if (pay.provider !== "mock") throw new ApiError(403, "Real payments cannot be completed in mock mode.");
  const customer = await getCurrentCustomer();
  let allowed = false;
  if (customer) {
    const owned = await db.query("SELECT 1 FROM orders WHERE id = $1 AND customer_id = $2", [pay.order_id, customer.id]);
    allowed = Boolean(owned.rows[0]);
  }
  if (!allowed) allowed = await guestCanAccessOrder(pay.order_id);
  if (!allowed) throw new ApiError(403, "You are not allowed to act on this payment.");
  const result = await completeMockPayment(db, reference, outcome, { customerId: customer?.id ?? null });
  return jsonOk({ result });
});
