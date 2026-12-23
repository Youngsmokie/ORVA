import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route, getOrigin } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getGuestCartToken } from "@/lib/server/cart";
import { placeOrderFromCart, type PlaceOrderInput } from "@/lib/server/orders";
import { startPaymentForOrder } from "@/lib/server/payments";
import { isEmail, passwordProblem } from "@/lib/shared";

/**
 * POST /api/orders — place an order from the current bag (reserving stock), then
 * initialise payment (Paystack with dynamic split, or local mock). The order stays
 * "pending_payment" until payment is verified server-side (verify endpoint / webhook).
 */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const customer = await getCurrentCustomer();
  if (customer && customer.status !== "active") throw new ApiError(403, "Your account has been suspended. Please contact support.");

  const input: PlaceOrderInput = {
    fulfilmentType: String(body.fulfilmentType || "delivery"),
    fullName: body.fullName,
    phone: body.phone,
    email: body.email,
    line1: body.line1,
    line2: body.line2,
    city: body.city,
    region: body.region,
    country: body.country,
    postalCode: body.postalCode,
    note: body.note,
    saveAddress: body.saveAddress !== false,
    addressId: body.addressId ? String(body.addressId) : undefined,
    createAccount: Boolean(body.createAccount),
    password: body.password,
  };

  // Up-front validation for guest checkout fields (clear messages before any DB writes).
  if (!customer) {
    if (input.fulfilmentType !== "pickup") {
      if (!isEmail(String(input.email || ""))) throw new ApiError(400, "Please enter a valid email address.");
      if (String(input.fullName || "").trim().length < 2) throw new ApiError(400, "Please enter the recipient's full name.");
    }
    if (input.createAccount) {
      const pwProblem = passwordProblem(String(input.password || ""));
      if (pwProblem) throw new ApiError(400, pwProblem);
      if (!isEmail(String(input.email || ""))) throw new ApiError(400, "Please enter a valid email address to create your account.");
    }
  }

  const db = await getDb();
  const guestToken = customer ? null : await getGuestCartToken();
  if (!customer && !guestToken) throw new ApiError(400, "Your bag is empty.");

  const placed = await placeOrderFromCart(db, input, { req, customerId: customer?.id ?? null, guestToken, appUrl: getOrigin(req) });
  if (!customer) {
    const { rememberGuestOrder } = await import("@/lib/server/orders");
    await rememberGuestOrder(placed.orderId);
  }

  // Start payment immediately. If Paystack initialisation fails, the order remains valid
  // (pending/failed payment) and the customer can retry from the order page.
  try {
    const payment = await startPaymentForOrder(db, placed.orderId, {
      email: placed.email,
      customerName: placed.customerName,
      appUrl: getOrigin(req),
    });
    return jsonOk(
      {
        orderId: placed.orderId,
        orderNumber: placed.orderNumber,
        totalMinor: placed.totals.total,
        payment,
        customerCreated: placed.isNewCustomer,
      },
      201,
    );
  } catch (err) {
    const message = err instanceof ApiError ? err.message : "We could not start the payment. Please try again from your order page.";
    return jsonOk(
      {
        orderId: placed.orderId,
        orderNumber: placed.orderNumber,
        totalMinor: placed.totals.total,
        payment: null,
        paymentError: message,
      },
      201,
    );
  }
});
