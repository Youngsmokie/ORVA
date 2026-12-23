import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { addToCart, getCartDTO, resolveCart } from "@/lib/server/cart";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getPublicSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

function emptyCart(commerce: { deliveryFeeMinor: number; freeDeliveryThresholdMinor: number; currency: string }) {
  return {
    id: "",
    items: [],
    itemCount: 0,
    subtotalMinor: 0,
    compareAtSubtotalMinor: 0,
    savingsMinor: 0,
    deliveryFeeMinor: 0,
    freeDeliveryThresholdMinor: Number(commerce.freeDeliveryThresholdMinor || 0),
    freeDeliveryRemainingMinor: Number(commerce.freeDeliveryThresholdMinor || 0),
    taxMinor: 0,
    totalMinor: 0,
    currency: commerce.currency || "GHS",
    hasUnavailable: false,
    updatedAt: new Date().toISOString(),
  };
}

/** GET /api/cart — current cart for the signed-in customer or guest cookie. */
export const GET = route(async () => {
  const db = await getDb();
  const identity = await resolveCart(db, { createIfMissing: false });
  if (!identity) {
    const settings = await getPublicSettings(db);
    return jsonOk({ cart: emptyCart(settings.commerce) });
  }
  const cart = await getCartDTO(db, identity.cartId);
  return jsonOk({ cart });
}, { csrf: false });

/** POST /api/cart { productId, variantId?, quantity } — add an item. */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const productId = String(body.productId || "");
  const variantId = body.variantId ? String(body.variantId) : null;
  const quantity = Math.trunc(Number(body.quantity || 1));
  if (!productId) throw new ApiError(400, "Product is required.");
  const customer = await getCurrentCustomer();
  if (customer && customer.status !== "active") throw new ApiError(403, "Your account has been suspended.");
  const db = await getDb();
  const identity = await resolveCart(db, { createIfMissing: true });
  if (!identity) throw new ApiError(400, "Could not initialise your bag.");
  const cart = await addToCart(db, identity, productId, variantId, quantity);
  return jsonOk({ cart }, 201);
});
