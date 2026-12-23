import "server-only";
import type { Queryable } from "./db";
import { ApiError } from "./http";
import { newId, hashPassword, verifyPassword } from "./crypto";
import { revokeAllSessions } from "./auth";
import { isEmail, str } from "../shared";
import { refreshProductRating } from "./catalog";

/* ---------------------------------------------------------------- profile --- */
export async function updateProfile(
  q: Queryable,
  customerId: string,
  input: { firstName?: string; lastName?: string; phone?: string; email?: string },
): Promise<{ emailChanged: boolean }> {
  const current = (await q.query("SELECT * FROM customers WHERE id = $1", [customerId])).rows[0];
  if (!current) throw new ApiError(404, "Account not found.");
  const first = str(input.firstName ?? current.first_name, 80);
  const last = str(input.lastName ?? current.last_name, 80);
  const phone = str(input.phone ?? current.phone ?? "", 30) || null;
  if (!first || !last) throw new ApiError(400, "First and last name are required.");
  let email = current.email;
  let emailChanged = false;
  if (input.email !== undefined) {
    const next = str(input.email, 200).toLowerCase();
    if (!isEmail(next)) throw new ApiError(400, "Please enter a valid email address.");
    if (next !== current.email) {
      const dup = await q.query("SELECT id FROM customers WHERE lower(email) = $1 AND id <> $2", [next, customerId]);
      if (dup.rows[0]) throw new ApiError(409, "That email address is already in use.");
      email = next;
      emailChanged = true;
    }
  }
  await q.query(
    `UPDATE customers SET first_name = $2, last_name = $3, phone = $4, email = $5,
       email_verified_at = CASE WHEN $6 THEN NULL ELSE email_verified_at END, updated_at = now() WHERE id = $1`,
    [customerId, first, last, phone, email, emailChanged],
  );
  return { emailChanged };
}

export async function changePassword(q: Queryable, customerId: string, currentPassword: string, newPassword: string): Promise<void> {
  const c = (await q.query("SELECT password_hash FROM customers WHERE id = $1", [customerId])).rows[0];
  if (!c || !(await verifyPassword(String(currentPassword || ""), c.password_hash))) {
    throw new ApiError(400, "Your current password is incorrect.");
  }
  const hash = await hashPassword(newPassword);
  await q.query("UPDATE customers SET password_hash = $2, updated_at = now() WHERE id = $1", [customerId, hash]);
  await revokeAllSessions(q, "customer", customerId);
}

/* -------------------------------------------------------------- addresses --- */
export type AddressInput = {
  label?: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  region: string;
  country?: string;
  postalCode?: string;
  isDefault?: boolean;
};

function mapAddress(a: any) {
  return {
    id: a.id as string,
    label: (a.label || "") as string,
    fullName: a.full_name as string,
    phone: a.phone as string,
    line1: a.line1 as string,
    line2: (a.line2 || "") as string,
    city: a.city as string,
    region: a.region as string,
    country: (a.country || "Ghana") as string,
    postalCode: (a.postal_code || "") as string,
    isDefault: Boolean(a.is_default),
  };
}

export async function listAddresses(q: Queryable, customerId: string) {
  const r = await q.query("SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at DESC", [customerId]);
  return r.rows.map(mapAddress);
}

/** Insert or update an address. Call inside db.tx when isDefault may change. */
export async function saveAddress(q: Queryable, customerId: string, input: AddressInput, addressId?: string | null): Promise<string> {
  const fullName = str(input.fullName, 120);
  const phone = str(input.phone, 30);
  const line1 = str(input.line1, 200);
  const city = str(input.city, 100);
  const region = str(input.region, 100);
  if (!fullName || !phone || !line1 || !city || !region) throw new ApiError(400, "Please complete all required address fields.");
  const label = str(input.label, 40) || "Address";
  const country = str(input.country || "Ghana", 80) || "Ghana";
  const postal = str(input.postalCode, 30) || null;
  const line2 = str(input.line2, 200) || null;
  const countRes = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM customer_addresses WHERE customer_id = $1", [customerId]);
  const existingCount = Number(countRes.rows[0]?.c ?? 0);
  const wantsDefault = Boolean(input.isDefault) || existingCount === 0;

  if (addressId) {
    const owned = await q.query("SELECT id FROM customer_addresses WHERE id = $1 AND customer_id = $2", [addressId, customerId]);
    if (!owned.rows[0]) throw new ApiError(404, "Address not found.");
    if (wantsDefault) await q.query("UPDATE customer_addresses SET is_default = FALSE WHERE customer_id = $1", [customerId]);
    await q.query(
      `UPDATE customer_addresses SET label = $3, full_name = $4, phone = $5, line1 = $6, line2 = $7, city = $8, region = $9, country = $10,
         postal_code = $11, is_default = CASE WHEN $12 THEN TRUE ELSE is_default END, updated_at = now()
       WHERE id = $1 AND customer_id = $2`,
      [addressId, customerId, label, fullName, phone, line1, line2, city, region, country, postal, wantsDefault],
    );
    return addressId;
  }

  if (wantsDefault) await q.query("UPDATE customer_addresses SET is_default = FALSE WHERE customer_id = $1", [customerId]);
  const id = newId("adr");
  await q.query(
    `INSERT INTO customer_addresses (id, customer_id, label, full_name, phone, line1, line2, city, region, country, postal_code, is_default)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [id, customerId, label, fullName, phone, line1, line2, city, region, country, postal, wantsDefault],
  );
  return id;
}

export async function deleteAddress(q: Queryable, customerId: string, addressId: string): Promise<void> {
  const del = await q.query("DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2 RETURNING is_default", [addressId, customerId]);
  if (del.rowCount === 0) throw new ApiError(404, "Address not found.");
  if (del.rows[0]?.is_default) {
    await q.query(
      "UPDATE customer_addresses SET is_default = TRUE WHERE id = (SELECT id FROM customer_addresses WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 1)",
      [customerId],
    );
  }
}

export async function setDefaultAddress(q: Queryable, customerId: string, addressId: string): Promise<void> {
  const owned = await q.query("SELECT id FROM customer_addresses WHERE id = $1 AND customer_id = $2", [addressId, customerId]);
  if (!owned.rows[0]) throw new ApiError(404, "Address not found.");
  await q.query("UPDATE customer_addresses SET is_default = FALSE WHERE customer_id = $1", [customerId]);
  await q.query("UPDATE customer_addresses SET is_default = TRUE, updated_at = now() WHERE id = $1", [addressId]);
}

/* --------------------------------------------------------------- wishlist --- */
export async function listWishlist(q: Queryable, customerId: string) {
  const r = await q.query(
    `SELECT w.product_id, w.created_at,
            p.name, p.slug, p.price_minor, p.compare_at_price_minor, p.stock_quantity, p.rating_avg, p.rating_count, p.status, p.approval_status,
            p.vendor_id, v.business_name AS vendor_name, v.status AS vendor_status, c.name AS category_name,
            (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS image_url
     FROM wishlists w JOIN products p ON p.id = w.product_id JOIN categories c ON c.id = p.category_id
     LEFT JOIN vendors v ON v.id = p.vendor_id
     WHERE w.customer_id = $1 ORDER BY w.created_at DESC`,
    [customerId],
  );
  return r.rows.map((row) => ({
    productId: row.product_id as string,
    addedAt: new Date(row.created_at).toISOString(),
    name: row.name as string,
    slug: row.slug as string,
    priceMinor: Number(row.price_minor),
    compareAtPriceMinor: row.compare_at_price_minor === null ? null : Number(row.compare_at_price_minor),
    imageUrl: row.image_url || null,
    categoryName: row.category_name as string,
    vendorName: row.vendor_id ? (row.vendor_name as string) : null,
    inStock: Number(row.stock_quantity) > 0 && row.status === "published" && row.approval_status === "approved" && (!row.vendor_id || row.vendor_status === "approved"),
  }));
}

export async function toggleWishlist(q: Queryable, customerId: string, productId: string): Promise<{ favorited: boolean }> {
  const p = await q.query("SELECT id FROM products WHERE id = $1 AND status = 'published' AND approval_status = 'approved'", [productId]);
  if (!p.rows[0]) throw new ApiError(404, "Product not found.");
  const existing = await q.query("SELECT 1 FROM wishlists WHERE customer_id = $1 AND product_id = $2", [customerId, productId]);
  if (existing.rows[0]) {
    await q.query("DELETE FROM wishlists WHERE customer_id = $1 AND product_id = $2", [customerId, productId]);
    return { favorited: false };
  }
  await q.query("INSERT INTO wishlists (customer_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [customerId, productId]);
  return { favorited: true };
}

export async function listWishlistIds(q: Queryable, customerId: string): Promise<string[]> {
  const r = await q.query<{ product_id: string }>("SELECT product_id FROM wishlists WHERE customer_id = $1", [customerId]);
  return r.rows.map((x) => x.product_id);
}

/* ----------------------------------------------------------------- reviews --- */
export async function canReviewProduct(q: Queryable, customerId: string, productId: string): Promise<{ canReview: boolean; orderItemId: string | null; reason?: string }> {
  const existing = await q.query("SELECT id FROM reviews WHERE customer_id = $1 AND product_id = $2", [customerId, productId]);
  if (existing.rows[0]) return { canReview: false, orderItemId: null, reason: "You have already reviewed this product." };
  const purchased = await q.query(
    `SELECT oi.id FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE oi.product_id = $1 AND o.customer_id = $2 AND o.payment_status IN ('paid','partially_refunded') AND o.status NOT IN ('cancelled','refunded','pending_payment','payment_failed')
     ORDER BY o.paid_at DESC LIMIT 1`,
    [productId, customerId],
  );
  if (!purchased.rows[0]) return { canReview: false, orderItemId: null, reason: "Only customers who have purchased and received this product can review it." };
  return { canReview: true, orderItemId: purchased.rows[0].id };
}

export async function createReview(
  q: Queryable,
  customerId: string,
  input: { productId: string; rating: number; title?: string; body?: string },
): Promise<{ id: string }> {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, "Please choose a rating between 1 and 5 stars.");
  const body = str(input.body, 1500);
  const title = str(input.title, 120) || null;
  if (body.length < 3) throw new ApiError(400, "Please write a short review.");
  const check = await canReviewProduct(q, customerId, input.productId);
  if (!check.canReview) throw new ApiError(403, check.reason || "You cannot review this product.");
  const id = newId("rev");
  await q.query(
    "INSERT INTO reviews (id, product_id, customer_id, order_item_id, rating, title, body, status) VALUES ($1,$2,$3,$4,$5,$6,$7,'published')",
    [id, input.productId, customerId, check.orderItemId, rating, title, body],
  );
  await refreshProductRating(q, input.productId);
  return { id };
}

export async function listCustomerReviews(q: Queryable, customerId: string) {
  const r = await q.query(
    `SELECT r.*, p.name AS product_name, p.slug AS product_slug FROM reviews r JOIN products p ON p.id = r.product_id
     WHERE r.customer_id = $1 ORDER BY r.created_at DESC`,
    [customerId],
  );
  return r.rows.map((r) => ({
    id: r.id as string,
    productName: r.product_name as string,
    productSlug: r.product_slug as string,
    rating: Number(r.rating),
    title: r.title,
    body: r.body,
    status: r.status,
    vendorReply: r.vendor_reply,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}
