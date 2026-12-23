import "server-only";
import type { Queryable } from "./db";
import { newId } from "./crypto";
import { ApiError } from "./http";

export async function addOrderHistory(
  q: Queryable,
  orderId: string,
  status: string,
  note: string,
  actorType = "system",
  actorId: string | null = null,
): Promise<void> {
  await q.query(
    "INSERT INTO order_status_history (id, order_id, status, note, actor_type, actor_id) VALUES ($1,$2,$3,$4,$5,$6)",
    [newId("osh"), orderId, status, note, actorType, actorId],
  );
}

/**
 * Atomically decrement stock for every item in an order (inside the caller's transaction).
 * Throws ApiError(409) if any product/variant lacks sufficient stock — the caller's
 * transaction must roll back so no partial decrement survives.
 */
export async function reserveOrderStock(q: Queryable, orderId: string): Promise<void> {
  const items = await q.query<{ id: string; product_id: string | null; variant_id: string | null; product_name: string; quantity: number }>(
    "SELECT id, product_id, variant_id, product_name, quantity FROM order_items WHERE order_id = $1",
    [orderId],
  );
  for (const it of items.rows) {
    const qty = Number(it.quantity);
    if (!it.product_id) throw new ApiError(409, `"${it.product_name}" is no longer available. Please place a new order.`);
    if (it.variant_id) {
      const v = await q.query(
        "UPDATE product_variants SET stock_quantity = stock_quantity - $1, updated_at = now() WHERE id = $2 AND stock_quantity >= $1 RETURNING id",
        [qty, it.variant_id],
      );
      if (v.rowCount === 0) throw new ApiError(409, `"${it.product_name}" no longer has enough stock in the selected option.`);
    }
    const p = await q.query(
      "UPDATE products SET stock_quantity = stock_quantity - $1, updated_at = now() WHERE id = $2 AND stock_quantity >= $1 RETURNING id",
      [qty, it.product_id],
    );
    if (p.rowCount === 0) throw new ApiError(409, `"${it.product_name}" no longer has enough stock.`);
  }
  await q.query("UPDATE orders SET stock_state = 'reserved', updated_at = now() WHERE id = $1", [orderId]);
}

async function addStockBack(q: Queryable, orderId: string): Promise<void> {
  const items = await q.query<{ product_id: string | null; variant_id: string | null; quantity: number }>(
    "SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = $1",
    [orderId],
  );
  for (const it of items.rows) {
    const qty = Number(it.quantity);
    if (it.product_id) {
      await q.query("UPDATE products SET stock_quantity = stock_quantity + $1, updated_at = now() WHERE id = $2", [qty, it.product_id]);
    }
    if (it.variant_id) {
      await q.query("UPDATE product_variants SET stock_quantity = stock_quantity + $1, updated_at = now() WHERE id = $2", [qty, it.variant_id]);
    }
  }
}

/**
 * Release stock reserved for an unpaid order (idempotent via orders.stock_state).
 * mode 'release': reserved → released (payment failed / expired / cancelled before pay).
 * mode 'restore': deducted → restored (paid order cancelled or fully refunded with restock).
 */
export async function releaseOrderStock(q: Queryable, orderId: string, mode: "release" | "restore" = "release"): Promise<boolean> {
  const from = mode === "release" ? "reserved" : "deducted";
  const to = mode === "release" ? "released" : "restored";
  const claimed = await q.query(
    "UPDATE orders SET stock_state = $2, updated_at = now() WHERE id = $1 AND stock_state = $3 RETURNING id",
    [orderId, to, from],
  );
  if (claimed.rowCount === 0) return false;
  await addStockBack(q, orderId);
  return true;
}
