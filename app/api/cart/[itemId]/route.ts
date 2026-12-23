import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { resolveCart, updateCartItem } from "@/lib/server/cart";

/** PATCH /api/cart/[itemId] { quantity } — update quantity (0 removes the line). */
export const PATCH = route(async (req, ctx) => {
  const { itemId } = await ctx.params;
  const body = await readJson(req);
  const db = await getDb();
  const identity = await resolveCart(db, { createIfMissing: false });
  if (!identity) throw new ApiError(404, "Your bag is empty.");
  const cart = await updateCartItem(db, identity, String(itemId), Number(body.quantity));
  return jsonOk({ cart });
});

/** DELETE /api/cart/[itemId] — remove a line. */
export const DELETE = route(async (_req, ctx) => {
  const { itemId } = await ctx.params;
  const db = await getDb();
  const identity = await resolveCart(db, { createIfMissing: false });
  if (!identity) throw new ApiError(404, "Your bag is empty.");
  const { removeCartItem } = await import("@/lib/server/cart");
  const cart = await removeCartItem(db, identity, String(itemId));
  return jsonOk({ cart });
});
