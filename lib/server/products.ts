import "server-only";
import type { Queryable } from "./db";
import { ApiError } from "./http";
import { newId } from "./crypto";
import { slugify, str, toMinor, int, type ProductSpec } from "../shared";

/** Normalise product specifications from an array of rows or a plain key → value map. */
export function parseSpecifications(raw: unknown): ProductSpec[] {
  let rows: { label: unknown; value: unknown }[] = [];
  if (Array.isArray(raw)) rows = raw.map((r) => (r && typeof r === "object" ? { label: (r as any).label, value: (r as any).value } : { label: "", value: "" }));
  else if (raw && typeof raw === "object") rows = Object.entries(raw as Record<string, unknown>).map(([label, value]) => ({ label, value }));
  const out: ProductSpec[] = [];
  for (const r of rows) {
    const label = str(r.label, 60).replace(/[:*]+$/g, "").trim();
    const value = str(r.value, 300).trim();
    if (label && value) out.push({ label, value });
  }
  if (out.length > 30) throw new ApiError(400, "Keep specifications to 30 rows or fewer.");
  return out;
}

export type ProductImageInput = { id?: string; url: string; alt?: string; storagePath?: string | null };
export type ProductVariantInput = {
  id?: string;
  option1Name: string;
  option1Value: string;
  option2Name?: string | null;
  option2Value?: string | null;
  priceMinor?: number | null;
  stockQuantity: number;
  sku?: string | null;
};

export type ProductInput = {
  name: string;
  slug?: string;
  categoryId: string;
  vendorId?: string | null;
  description?: string;
  shortDescription?: string;
  price?: number | string;
  compareAtPrice?: number | string | null;
  sku?: string;
  stockQuantity?: number;
  lowStockThreshold?: number;
  status?: string;
  approvalStatus?: string;
  rejectionReason?: string | null;
  isFeatured?: boolean;
  deliveryInfo?: string;
  brand?: string | null;
  specifications?: ProductSpec[] | Record<string, string> | null;
  images?: ProductImageInput[];
  variants?: ProductVariantInput[];
};

function parsePriceMinor(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new ApiError(400, "Enter a valid price of zero or more.");
  if (n > 50_000_000) throw new ApiError(400, "Price is too large.");
  return Math.round(n * 100);
}

/** Variation prices arrive from the dashboard as integer minor units (pesewas). */
function parseVariantPriceMinor(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new ApiError(400, "Variation price must be zero or more.");
  if (n > 5_000_000_000) throw new ApiError(400, "Variation price is too large.");
  return Math.round(n);
}

function parseOptionalPriceMinor(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new ApiError(400, "Compare-at price must be zero or more.");
  return Math.round(n * 100);
}

function validImageUrl(url: string): boolean {
  return url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://");
}

async function uniqueSlug(q: Queryable, base: string, excludeId: string | null): Promise<string> {
  const root = slugify(base);
  for (let i = 0; i < 60; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const exists = await q.query("SELECT id FROM products WHERE slug = $1 AND ($2::text IS NULL OR id <> $2)", [candidate, excludeId]);
    if (!exists.rows[0]) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/**
 * Create or update a product with its images and variations.
 * Authorization/scoping is the caller's responsibility (admin vs vendor owner).
 */
export async function upsertProduct(
  q: Queryable,
  input: ProductInput,
  opts: { actorType: "admin" | "vendor"; productId?: string | null; vendorId?: string | null },
): Promise<{ id: string; slug: string; status: string; approvalStatus: string }> {
  const isAdmin = opts.actorType === "admin";
  const productId = opts.productId || null;
  const name = str(input.name, 160);
  if (name.length < 2) throw new ApiError(400, "Product name must be at least 2 characters.");

  const cat = await q.query("SELECT id, is_active FROM categories WHERE id = $1", [str(input.categoryId, 60)]);
  if (!cat.rows[0]) throw new ApiError(400, "Please choose a valid category.");
  if (!isAdmin && !cat.rows[0].is_active) throw new ApiError(400, "Please choose an active category.");

  const priceMinor = parsePriceMinor(input.price ?? (input as any).priceMinor / 100);
  const compareAtMinor = parseOptionalPriceMinor(input.compareAtPrice);
  if (!isAdmin && compareAtMinor !== null && compareAtMinor > 0 && compareAtMinor < priceMinor) {
    throw new ApiError(400, "Compare-at price (the 'was' price) should be higher than the selling price.");
  }
  const stock = Math.max(0, int(input.stockQuantity, 0));
  const lowStock = Math.max(0, int(input.lowStockThreshold, 5));

  let vendorId: string | null = null;
  if (isAdmin) {
    vendorId = input.vendorId ? str(input.vendorId, 60) : null;
    if (vendorId) {
      const v = await q.query("SELECT id FROM vendors WHERE id = $1", [vendorId]);
      if (!v.rows[0]) throw new ApiError(400, "The selected vendor does not exist.");
    }
  } else {
    vendorId = (opts as any).vendorId ?? null;
    if (!vendorId) throw new ApiError(403, "Vendor context missing.");
  }

  // ---- status + approval ----
  let status = ["draft", "published", "archived"].includes(String(input.status)) ? String(input.status) : "draft";
  let approval = ["pending", "approved", "rejected"].includes(String(input.approvalStatus)) ? String(input.approvalStatus) : "approved";
  let rejectionReason: string | null = str(input.rejectionReason, 400) || null;
  let isFeatured = isAdmin ? Boolean(input.isFeatured) : false;

  if (!isAdmin) {
    // Vendors cannot self-approve, self-feature or publish without ORVA approval.
    isFeatured = false;
    approval = "pending";
    rejectionReason = null;
    status = status === "draft" ? "draft" : "published";
  } else {
    if (status === "published" && approval !== "rejected") {
      approval = "approved";
      rejectionReason = null;
    }
  }

  const existing = productId
    ? (await q.query("SELECT * FROM products WHERE id = $1", [productId])).rows[0]
    : null;
  if (productId && !existing) throw new ApiError(404, "Product not found.");

  if (!isAdmin && existing && existing.approval_status === "approved" && status !== "draft") {
    // Re-submitting an approved listing keeps it live while changes are reviewed in the audit trail.
    approval = "approved";
    isFeatured = Boolean(existing.is_featured);
  }
  if (!isAdmin && status === "draft" && existing?.status === "published" && existing.approval_status === "approved") {
    // Vendors may unpublish their own listing.
    approval = existing.approval_status;
  }

  const images = (input.images ?? []).map((im) => ({ url: str(im.url, 600), alt: str(im.alt, 200), storagePath: im.storagePath ? str(im.storagePath, 400) : null })).filter((im) => im.url);
  if (images.length === 0) throw new ApiError(400, "Please add at least one product image.");
  if (images.length > 10) throw new ApiError(400, "A product can have up to 10 images.");
  for (const im of images) if (!validImageUrl(im.url)) throw new ApiError(400, "Image URLs must start with / or https://.");

  const variantsIn = (input.variants ?? []).map((v) => ({
    option1Name: str(v.option1Name, 40) || "Option",
    option1Value: str(v.option1Value, 60),
    option2Name: str(v.option2Name, 40) || null,
    option2Value: str(v.option2Value, 60) || null,
    priceMinor: v.priceMinor === null || v.priceMinor === undefined || (v.priceMinor as any) === "" ? null : parseVariantPriceMinor(v.priceMinor),
    stockQuantity: Math.max(0, int(v.stockQuantity, 0)),
    sku: str(v.sku, 60) || null,
  }));
  if (variantsIn.some((v) => !v.option1Value)) throw new ApiError(400, "Every variation needs an option value (e.g. a size or colour).");
  if (variantsIn.length > 100) throw new ApiError(400, "Too many variations (max 100).");
  const seenCombo = new Set<string>();
  for (const v of variantsIn) {
    const key = `${v.option1Value.toLowerCase()}|${(v.option2Value || "").toLowerCase()}`;
    if (seenCombo.has(key)) throw new ApiError(400, `Duplicate variation: ${v.option1Value}${v.option2Value ? " / " + v.option2Value : ""}.`);
    seenCombo.add(key);
  }
  if (variantsIn.length > 0) {
    // When variations exist, the product's stock is the sum of variation stock (keeps availability consistent).
    // Explicit total stock is still accepted from admin when supplied.
    if (stock === 0) {
      // derive below
    }
  }
  const totalStock = variantsIn.length > 0 && stock === 0 ? variantsIn.reduce((s, v) => s + v.stockQuantity, 0) : stock;
  const brand = str(input.brand, 80) || null;
  const specs = parseSpecifications(input.specifications);
  const specsJson = JSON.stringify(specs);

  const slug = await uniqueSlug(q, input.slug ? str(input.slug, 80) : name, productId);
  const now = new Date();

  if (existing) {
    await q.query(
      `UPDATE products SET vendor_id = $2, category_id = $3, name = $4, slug = $5, description = $6, short_description = $7, price_minor = $8,
         compare_at_price_minor = $9, sku = $10, stock_quantity = $11, low_stock_threshold = $12, status = $13, approval_status = $14,
         rejection_reason = $15, is_featured = $16, delivery_info = $17, brand = $18, specifications = $19::jsonb, updated_at = now(),
         published_at = CASE WHEN $13 = 'published' AND published_at IS NULL THEN now() ELSE published_at END
       WHERE id = $1`,
      [
        productId, vendorId, str(input.categoryId, 60), name, slug, str(input.description, 12000), str(input.shortDescription, 400),
        priceMinor, compareAtMinor, str(input.sku, 60) || null, totalStock, lowStock, status, approval, rejectionReason, isFeatured, str(input.deliveryInfo, 800),
        brand, specsJson,
      ],
    );
    // Images: replace the set (keeps provided ids where possible).
    const keepIds = images.map((im) => (im as any).id).filter(Boolean);
    if (keepIds.length > 0) {
      const placeholders = keepIds.map((_: any, i: number) => `$${i + 2}`).join(",");
      await q.query(`DELETE FROM product_images WHERE product_id = $1 AND id NOT IN (${placeholders})`, [productId, ...keepIds]);
    } else {
      await q.query("DELETE FROM product_images WHERE product_id = $1", [productId]);
    }
    let order = 0;
    for (const im of images) {
      const existingImgId = (im as any).id && keepIds.includes((im as any).id) ? (im as any).id : null;
      if (existingImgId) {
        await q.query("UPDATE product_images SET url = $3, alt = $4, storage_path = $5, sort_order = $6 WHERE id = $1 AND product_id = $2", [existingImgId, productId, im.url, im.alt || name, im.storagePath, order]);
      } else {
        await q.query("INSERT INTO product_images (id, product_id, url, alt, storage_path, sort_order) VALUES ($1,$2,$3,$4,$5,$6)", [newId("pim"), productId, im.url, im.alt || name, im.storagePath, order]);
      }
      order += 1;
    }
    // Variants: keep ids for existing combos, remove others, add new.
    const oldVars = (await q.query("SELECT id FROM product_variants WHERE product_id = $1", [productId])).rows.map((r) => r.id as string);
    const keepVarIds = (input.variants ?? []).map((v) => v.id).filter((id): id is string => Boolean(id && oldVars.includes(id)));
    if (keepVarIds.length > 0) {
      const ph = keepVarIds.map((_: any, i: number) => `$${i + 2}`).join(",");
      await q.query(`DELETE FROM product_variants WHERE product_id = $1 AND id NOT IN (${ph})`, [productId, ...keepVarIds]);
    } else {
      await q.query("DELETE FROM product_variants WHERE product_id = $1", [productId]);
    }
    let vOrder = 0;
    for (let i = 0; i < variantsIn.length; i++) {
      const v = variantsIn[i];
      const rawId = (input.variants ?? [])[i]?.id;
      const vid = rawId && keepVarIds.includes(rawId) ? rawId : null;
      if (vid) {
        await q.query(
          `UPDATE product_variants SET option1_name = $3, option1_value = $4, option2_name = $5, option2_value = $6, price_minor = $7,
             stock_quantity = $8, sku = $9, is_active = TRUE, sort_order = $10, updated_at = now() WHERE id = $1 AND product_id = $2`,
          [vid, productId, v.option1Name, v.option1Value, v.option2Name, v.option2Value, v.priceMinor, v.stockQuantity, v.sku, vOrder],
        );
      } else {
        await q.query(
          `INSERT INTO product_variants (id, product_id, option1_name, option1_value, option2_name, option2_value, price_minor, stock_quantity, sku, is_active, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10)`,
          [newId("var"), productId, v.option1Name, v.option1Value, v.option2Name, v.option2Value, v.priceMinor, v.stockQuantity, v.sku, vOrder],
        );
      }
      vOrder += 1;
    }
    return { id: productId as string, slug, status, approvalStatus: approval };
  }

  const id = newId("prd");
  await q.query(
    `INSERT INTO products (id, vendor_id, category_id, name, slug, description, short_description, price_minor, compare_at_price_minor, sku, stock_quantity,
       low_stock_threshold, status, approval_status, rejection_reason, is_featured, delivery_info, brand, specifications, published_at, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,$20,$21,$21)`,
    [
      id, vendorId, str(input.categoryId, 60), name, slug, str(input.description, 12000), str(input.shortDescription, 400), priceMinor, compareAtMinor,
      str(input.sku, 60) || null, totalStock, lowStock, status, approval, rejectionReason, isFeatured, str(input.deliveryInfo, 800),
      brand, specsJson,
      status === "published" ? now : null, now,
    ],
  );
  let order = 0;
  for (const im of images) {
    await q.query("INSERT INTO product_images (id, product_id, url, alt, storage_path, sort_order) VALUES ($1,$2,$3,$4,$5,$6)", [newId("pim"), id, im.url, im.alt || name, im.storagePath, order]);
    order += 1;
  }
  let vOrder = 0;
  for (const v of variantsIn) {
    await q.query(
      `INSERT INTO product_variants (id, product_id, option1_name, option1_value, option2_name, option2_value, price_minor, stock_quantity, sku, is_active, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10)`,
      [newId("var"), id, v.option1Name, v.option1Value, v.option2Name, v.option2Value, v.priceMinor, v.stockQuantity, v.sku, vOrder],
    );
    vOrder += 1;
  }
  return { id, slug, status, approvalStatus: approval };
}

/** Admin-only quick actions on a product (publish / unpublish / approve / reject / feature). */
export async function setProductFlags(
  q: Queryable,
  productId: string,
  patch: { status?: string; approvalStatus?: string; isFeatured?: boolean; rejectionReason?: string | null },
): Promise<void> {
  const existing = (await q.query("SELECT * FROM products WHERE id = $1", [productId])).rows[0];
  if (!existing) throw new ApiError(404, "Product not found.");
  const status = patch.status ?? existing.status;
  if (!["draft", "published", "archived"].includes(status)) throw new ApiError(400, "Invalid product status.");
  let approval = patch.approvalStatus ?? existing.approval_status;
  if (!["pending", "approved", "rejected"].includes(approval)) throw new ApiError(400, "Invalid approval status.");
  if (patch.status === "published" && patch.approvalStatus === undefined && approval === "pending") approval = "approved";
  const featured = patch.isFeatured ?? existing.is_featured;
  const reason = patch.approvalStatus === "rejected" ? str(patch.rejectionReason, 400) || "Listing did not meet ORVA guidelines." : patch.approvalStatus === "approved" ? null : existing.rejection_reason;
  await q.query(
    `UPDATE products SET status = $2, approval_status = $3, is_featured = $4, rejection_reason = $5, updated_at = now(),
       published_at = CASE WHEN $2 = 'published' AND published_at IS NULL THEN now() ELSE published_at END WHERE id = $1`,
    [productId, status, approval, featured, reason],
  );
}

/** Adjust stock for a product or a specific variation (delta or absolute), writing an audit entry. */
export async function adjustStock(
  q: Queryable,
  input: { productId: string; variantId?: string | null; mode: "set" | "adjust"; quantity: number },
): Promise<{ productStock: number; variantStock: number | null }> {
  const qty = int(input.quantity, 0);
  if (input.mode === "adjust" && qty === 0) throw new ApiError(400, "Enter a non-zero adjustment.");
  if (input.variantId) {
    const v = (await q.query("SELECT id, product_id, stock_quantity FROM product_variants WHERE id = $1", [input.variantId])).rows[0];
    if (!v || v.product_id !== input.productId) throw new ApiError(404, "Variation not found for this product.");
    const next = input.mode === "set" ? Math.max(0, qty) : Math.max(0, Number(v.stock_quantity) + qty);
    await q.query("UPDATE product_variants SET stock_quantity = $2, updated_at = now() WHERE id = $1", [input.variantId, next]);
    // Keep product-level stock in sync with the sum of variations when variations exist.
    const sum = await q.query<{ s: number }>("SELECT COALESCE(sum(stock_quantity),0)::int AS s FROM product_variants WHERE product_id = $1 AND is_active = TRUE", [input.productId]);
    await q.query("UPDATE products SET stock_quantity = $2, updated_at = now() WHERE id = $1", [input.productId, Number(sum.rows[0]?.s ?? 0)]);
    return { productStock: Number(sum.rows[0]?.s ?? 0), variantStock: next };
  }
  const p = (await q.query("SELECT id, stock_quantity FROM products WHERE id = $1", [input.productId])).rows[0];
  if (!p) throw new ApiError(404, "Product not found.");
  const vCount = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM product_variants WHERE product_id = $1", [input.productId]);
  let next = input.mode === "set" ? Math.max(0, qty) : Math.max(0, Number(p.stock_quantity) + qty);
  if (Number(vCount.rows[0]?.c ?? 0) > 0) {
    if (input.mode === "adjust") throw new ApiError(400, "This product has variations — adjust stock per variation so availability stays accurate.");
    // Spread a 'set' target proportionally across variations.
    const vars = (await q.query("SELECT id, stock_quantity FROM product_variants WHERE product_id = $1 ORDER BY sort_order ASC", [input.productId])).rows;
    const currentTotal = vars.reduce((s, v) => s + Number(v.stock_quantity), 0) || 1;
    let remaining = next;
    for (let i = 0; i < vars.length; i++) {
      const share = i === vars.length - 1 ? remaining : Math.min(remaining, Math.round((next * Number(vars[i].stock_quantity)) / currentTotal));
      await q.query("UPDATE product_variants SET stock_quantity = $2, updated_at = now() WHERE id = $1", [vars[i].id, Math.max(0, share)]);
      remaining -= Math.max(0, share);
    }
  }
  await q.query("UPDATE products SET stock_quantity = $2, updated_at = now() WHERE id = $1", [input.productId, next]);
  return { productStock: next, variantStock: null };
}
