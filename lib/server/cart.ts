import "server-only";
import { cookies } from "next/headers";
import type { Queryable } from "./db";
import { ApiError } from "./http";
import { newId, randomToken } from "./crypto";
import { getCurrentCustomer } from "./auth";
import { getSettings } from "./settings";

export const CART_COOKIE = "orva_cart";
const MAX_LINE_QTY = 10;

export type CartIdentity = { customerId: string | null; guestToken: string | null; cartId: string };

export type CartItemDTO = {
  id: string;
  productId: string;
  variantId: string | null;
  slug: string;
  name: string;
  imageUrl: string | null;
  variantLabel: string | null;
  unitPriceMinor: number;
  compareAtPriceMinor: number | null;
  quantity: number;
  lineTotalMinor: number;
  stockAvailable: number;
  maxQty: number;
  inStock: boolean;
  available: boolean;
  unavailableReason: string | null;
  vendorId: string | null;
  vendorName: string | null;
  isOrva: boolean;
};

export type CartDTO = {
  id: string;
  items: CartItemDTO[];
  itemCount: number;
  subtotalMinor: number;
  compareAtSubtotalMinor: number;
  savingsMinor: number;
  deliveryFeeMinor: number;
  freeDeliveryThresholdMinor: number;
  freeDeliveryRemainingMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  hasUnavailable: boolean;
  updatedAt: string;
};

export async function setGuestCartCookie(token: string): Promise<void> {
  const jar = await cookies();
  jar.set(CART_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: (process.env.APP_URL || "").startsWith("https://"),
  });
}

export async function getGuestCartToken(): Promise<string | null> {
  try {
    const jar = await cookies();
    return jar.get(CART_COOKIE)?.value || null;
  } catch {
    return null;
  }
}

async function findOrCreateActiveCart(q: Queryable, customerId: string | null, guestToken: string | null): Promise<string> {
  if (customerId) {
    const existing = await q.query<{ id: string }>(
      "SELECT id FROM carts WHERE customer_id = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
      [customerId],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const id = newId("cart");
    await q.query("INSERT INTO carts (id, customer_id, status) VALUES ($1,$2,'active')", [id, customerId]);
    return id;
  }
  if (guestToken) {
    const existing = await q.query<{ id: string }>(
      "SELECT id FROM carts WHERE guest_token = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
      [guestToken],
    );
    if (existing.rows[0]) return existing.rows[0].id;
    const id = newId("cart");
    await q.query("INSERT INTO carts (id, guest_token, status) VALUES ($1,$2,'active')", [id, guestToken]);
    return id;
  }
  throw new ApiError(400, "Cart session not initialised.");
}

/**
 * Resolve the cart for the current request. For signed-in customers this is their
 * persistent DB cart; for guests a cookie-bound cart is created when createIfMissing.
 */
export async function resolveCart(q: Queryable, opts: { createIfMissing?: boolean } = {}): Promise<CartIdentity | null> {
  const customer = await getCurrentCustomer();
  if (customer) {
    if (customer.status !== "active") throw new ApiError(403, "Your account has been suspended.");
    const cartId = await findOrCreateActiveCart(q, customer.id, null);
    return { customerId: customer.id, guestToken: null, cartId };
  }
  let token = await getGuestCartToken();
  if (!token) {
    if (!opts.createIfMissing) return null;
    token = randomToken(24);
    await setGuestCartCookie(token);
  }
  const cartId = await findOrCreateActiveCart(q, null, token);
  return { customerId: null, guestToken: token, cartId };
}

type RawItem = {
  id: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  product_name: string;
  product_slug: string;
  price_minor: number;
  compare_at_price_minor: number | null;
  product_stock: number;
  product_status: string;
  approval_status: string;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_status: string | null;
  image_url: string | null;
  variant_price_minor: number | null;
  variant_stock: number | null;
  variant_active: boolean | null;
  option1_name: string | null;
  option1_value: string | null;
  option2_name: string | null;
  option2_value: string | null;
};

export async function getCartDTO(q: Queryable, cartId: string): Promise<CartDTO> {
  const settings = await getSettings(q);
  const res = await q.query<RawItem>(
    `SELECT ci.id, ci.product_id, ci.variant_id, ci.quantity,
            p.name AS product_name, p.slug AS product_slug, p.price_minor, p.compare_at_price_minor,
            p.stock_quantity AS product_stock, p.status AS product_status, p.approval_status,
            p.vendor_id, v.business_name AS vendor_name, v.status AS vendor_status,
            (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS image_url,
            pv.price_minor AS variant_price_minor, pv.stock_quantity AS variant_stock, pv.is_active AS variant_active,
            pv.option1_name, pv.option1_value, pv.option2_name, pv.option2_value
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     LEFT JOIN vendors v ON v.id = p.vendor_id
     LEFT JOIN product_variants pv ON pv.id = ci.variant_id
     WHERE ci.cart_id = $1
     ORDER BY ci.created_at ASC`,
    [cartId],
  );

  const items: CartItemDTO[] = res.rows.map((r) => {
    const publicOk = r.product_status === "published" && r.approval_status === "approved" && (!r.vendor_id || r.vendor_status === "approved");
    const variantRequired = r.variant_id !== null;
    const variantOk = !variantRequired || (r.variant_active === true);
    const unit = r.variant_price_minor !== null && r.variant_price_minor !== undefined ? Number(r.variant_price_minor) : Number(r.price_minor);
    const stock = variantRequired ? Number(r.variant_stock ?? 0) : Number(r.product_stock);
    let unavailableReason: string | null = null;
    if (!publicOk) unavailableReason = "This product is no longer available.";
    else if (!variantOk) unavailableReason = "The selected option is no longer available.";
    else if (stock <= 0) unavailableReason = "Out of stock.";
    const available = !unavailableReason;
    const label = variantRequired
      ? [r.option1_name && r.option1_value ? `${r.option1_name}: ${r.option1_value}` : r.option1_value, r.option2_name && r.option2_value ? `${r.option2_name}: ${r.option2_value}` : r.option2_value]
          .filter(Boolean)
          .join(" · ")
      : null;
    const qty = Math.min(Number(r.quantity), Math.max(stock, 1));
    return {
      id: r.id,
      productId: r.product_id,
      variantId: r.variant_id,
      slug: r.product_slug,
      name: r.product_name,
      imageUrl: r.image_url,
      variantLabel: label,
      unitPriceMinor: unit,
      compareAtPriceMinor: r.compare_at_price_minor === null ? null : Number(r.compare_at_price_minor),
      quantity: Number(r.quantity),
      lineTotalMinor: available ? unit * Number(r.quantity) : 0,
      stockAvailable: stock,
      maxQty: Math.min(stock, MAX_LINE_QTY),
      inStock: stock > 0,
      available,
      unavailableReason,
      vendorId: r.vendor_id,
      vendorName: r.vendor_name,
      isOrva: !r.vendor_id,
    };
  });

  const available = items.filter((i) => i.available);
  const subtotal = available.reduce((s, i) => s + i.lineTotalMinor, 0);
  const compareTotal = available.reduce((s, i) => s + (i.compareAtPriceMinor && i.compareAtPriceMinor > i.unitPriceMinor ? i.compareAtPriceMinor : i.unitPriceMinor) * i.quantity, 0);
  const threshold = Number(settings.commerce.freeDeliveryThresholdMinor || 0);
  const deliveryFee = subtotal === 0 ? 0 : threshold > 0 && subtotal >= threshold ? 0 : Number(settings.commerce.deliveryFeeMinor || 0);
  const tax = Math.round((subtotal * Number(settings.commerce.taxRatePercent || 0)) / 100);
  const cartRow = await q.query<{ updated_at: string }>("SELECT updated_at FROM carts WHERE id = $1", [cartId]);
  return {
    id: cartId,
    items,
    itemCount: available.reduce((s, i) => s + i.quantity, 0),
    subtotalMinor: subtotal,
    compareAtSubtotalMinor: compareTotal,
    savingsMinor: Math.max(0, compareTotal - subtotal),
    deliveryFeeMinor: deliveryFee,
    freeDeliveryThresholdMinor: threshold,
    freeDeliveryRemainingMinor: threshold > 0 ? Math.max(0, threshold - subtotal) : 0,
    taxMinor: tax,
    totalMinor: subtotal + deliveryFee + tax,
    currency: settings.commerce.currency || "GHS",
    hasUnavailable: items.some((i) => !i.available),
    updatedAt: cartRow.rows[0] ? new Date(cartRow.rows[0].updated_at).toISOString() : new Date().toISOString(),
  };
}

function variantLabel(option1: string, option2: string | null): string {
  return option2 ? `${option1} / ${option2}` : option1;
}

export async function addToCart(q: Queryable, identity: CartIdentity, productId: string, variantId: string | null, quantity: number) {
  const qty = Math.max(1, Math.min(Math.trunc(Number(quantity) || 1), MAX_LINE_QTY));
  const pRes = await q.query(
    `SELECT p.id, p.name, p.price_minor, p.stock_quantity, p.status, p.approval_status, p.vendor_id, v.status AS vendor_status,
            (SELECT count(*)::int FROM product_variants pv WHERE pv.product_id = p.id AND pv.is_active = TRUE) AS variant_count
     FROM products p LEFT JOIN vendors v ON v.id = p.vendor_id WHERE p.id = $1`,
    [productId],
  );
  const p = pRes.rows[0];
  if (!p || p.status !== "published" || p.approval_status !== "approved" || (p.vendor_id && p.vendor_status !== "approved")) {
    throw new ApiError(404, "This product is not available.");
  }
  let stock = Number(p.stock_quantity);
  if (Number(p.variant_count) > 0) {
    if (!variantId) throw new ApiError(400, "Please choose a product option first.");
    const vRes = await q.query("SELECT id, stock_quantity, is_active, product_id FROM product_variants WHERE id = $1", [variantId]);
    const v = vRes.rows[0];
    if (!v || v.product_id !== productId || !v.is_active) throw new ApiError(400, "The selected option is not available.");
    stock = Number(v.stock_quantity);
  } else if (variantId) {
    throw new ApiError(400, "Invalid product option.");
  }
  const existing = await q.query<{ id: string; quantity: number }>(
    "SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND variant_id IS NOT DISTINCT FROM $3",
    [identity.cartId, productId, variantId],
  );
  const newQty = (existing.rows[0]?.quantity ?? 0) + qty;
  if (newQty > stock) {
    throw new ApiError(409, stock <= 0 ? "Sorry, this item is out of stock." : `Only ${stock} unit${stock === 1 ? "" : "s"} available${existing.rows[0] ? ` (you already have ${existing.rows[0].quantity} in your bag)` : ""}.`);
  }
  if (newQty > MAX_LINE_QTY) throw new ApiError(400, `You can order up to ${MAX_LINE_QTY} units of this item per order.`);
  if (existing.rows[0]) {
    await q.query("UPDATE cart_items SET quantity = $1, updated_at = now() WHERE id = $2", [newQty, existing.rows[0].id]);
  } else {
    await q.query("INSERT INTO cart_items (id, cart_id, product_id, variant_id, quantity) VALUES ($1,$2,$3,$4,$5)", [
      newId("ci"),
      identity.cartId,
      productId,
      variantId,
      qty,
    ]);
  }
  await q.query("UPDATE carts SET updated_at = now() WHERE id = $1", [identity.cartId]);
  return getCartDTO(q, identity.cartId);
}

export async function updateCartItem(q: Queryable, identity: CartIdentity, itemId: string, quantity: number) {
  const qty = Math.trunc(Number(quantity));
  const itemRes = await q.query(
    `SELECT ci.id, ci.product_id, ci.variant_id, ci.cart_id, p.stock_quantity AS product_stock, pv.stock_quantity AS variant_stock
     FROM cart_items ci JOIN products p ON p.id = ci.product_id LEFT JOIN product_variants pv ON pv.id = ci.variant_id
     WHERE ci.id = $1 AND ci.cart_id = $2`,
    [itemId, identity.cartId],
  );
  const item = itemRes.rows[0];
  if (!item) throw new ApiError(404, "Cart item not found.");
  if (!Number.isFinite(qty) || qty <= 0) {
    await q.query("DELETE FROM cart_items WHERE id = $1", [itemId]);
  } else {
    const stock = item.variant_id ? Number(item.variant_stock ?? 0) : Number(item.product_stock);
    if (qty > stock) throw new ApiError(409, `Only ${stock} unit${stock === 1 ? "" : "s"} available.`);
    if (qty > MAX_LINE_QTY) throw new ApiError(400, `Maximum ${MAX_LINE_QTY} units per item.`);
    await q.query("UPDATE cart_items SET quantity = $1, updated_at = now() WHERE id = $2", [qty, itemId]);
  }
  await q.query("UPDATE carts SET updated_at = now() WHERE id = $1", [identity.cartId]);
  return getCartDTO(q, identity.cartId);
}

export async function removeCartItem(q: Queryable, identity: CartIdentity, itemId: string) {
  await q.query("DELETE FROM cart_items WHERE id = $1 AND cart_id = $2", [itemId, identity.cartId]);
  await q.query("UPDATE carts SET updated_at = now() WHERE id = $1", [identity.cartId]);
  return getCartDTO(q, identity.cartId);
}

export async function clearCart(q: Queryable, cartId: string) {
  await q.query("DELETE FROM cart_items WHERE cart_id = $1", [cartId]);
  await q.query("UPDATE carts SET updated_at = now() WHERE id = $1", [cartId]);
}

/** Merge the guest cart into the customer's persistent cart after sign-in/registration. */
export async function mergeGuestCart(q: Queryable, customerId: string): Promise<void> {
  const token = await getGuestCartToken();
  if (!token) return;
  const guest = await q.query<{ id: string }>("SELECT id FROM carts WHERE guest_token = $1 AND status = 'active'", [token]);
  if (!guest.rows[0]) return;
  const guestItems = await q.query<{ product_id: string; variant_id: string | null; quantity: number }>(
    "SELECT product_id, variant_id, quantity FROM cart_items WHERE cart_id = $1",
    [guest.rows[0].id],
  );
  if (guestItems.rows.length > 0) {
    const customerCartId = await findOrCreateActiveCart(q, customerId, null);
    for (const gi of guestItems.rows) {
      const existing = await q.query<{ id: string; quantity: number }>(
        "SELECT id, quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2 AND variant_id IS NOT DISTINCT FROM $3",
        [customerCartId, gi.product_id, gi.variant_id],
      );
      if (existing.rows[0]) {
        const merged = Math.min(existing.rows[0].quantity + Number(gi.quantity), MAX_LINE_QTY);
        await q.query("UPDATE cart_items SET quantity = $1, updated_at = now() WHERE id = $2", [merged, existing.rows[0].id]);
      } else {
        await q.query("INSERT INTO cart_items (id, cart_id, product_id, variant_id, quantity) VALUES ($1,$2,$3,$4,$5)", [
          newId("ci"),
          customerCartId,
          gi.product_id,
          gi.variant_id,
          Math.min(Number(gi.quantity), MAX_LINE_QTY),
        ]);
      }
    }
    await q.query("UPDATE carts SET status = 'converted', updated_at = now() WHERE id = $1", [guest.rows[0].id]);
  }
  const jar = await cookies();
  jar.set(CART_COOKIE, "", { path: "/", maxAge: 0 });
}
