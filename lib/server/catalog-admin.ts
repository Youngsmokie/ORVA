import "server-only";
import type { Queryable } from "./db";
import { ApiError } from "./http";
import { fromMinor, type ProductSpec } from "../shared";
import { parseSpecifications, type ProductInput } from "./products";

export type EditableImage = { id?: string; url: string; alt: string; storagePath: string | null };
export type EditableVariant = {
  id: string;
  option1Name: string;
  option1Value: string;
  option2Name: string | null;
  option2Value: string | null;
  price: number | null;
  stockQuantity: number;
  sku: string | null;
};
export type EditableProduct = {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  vendorId: string | null;
  vendorName: string | null;
  description: string;
  shortDescription: string;
  price: number;
  compareAtPrice: number | null;
  sku: string | null;
  stockQuantity: number;
  lowStockThreshold: number;
  status: string;
  approvalStatus: string;
  rejectionReason: string | null;
  isFeatured: boolean;
  deliveryInfo: string;
  brand: string;
  specifications: ProductSpec[];
  soldCount: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
  images: EditableImage[];
  variants: EditableVariant[];
};

export async function getEditableProduct(q: Queryable, productId: string): Promise<EditableProduct | null> {
  const r = await q.query("SELECT p.*, v.business_name AS vendor_name FROM products p LEFT JOIN vendors v ON v.id = p.vendor_id WHERE p.id = $1", [productId]);
  const p = r.rows[0];
  if (!p) return null;
  const [images, variants] = await Promise.all([
    q.query("SELECT id, url, alt, storage_path FROM product_images WHERE product_id = $1 ORDER BY sort_order ASC, created_at ASC", [productId]),
    q.query("SELECT * FROM product_variants WHERE product_id = $1 ORDER BY sort_order ASC, created_at ASC", [productId]),
  ]);
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    categoryId: p.category_id,
    vendorId: p.vendor_id ?? null,
    vendorName: p.vendor_name ?? null,
    description: p.description || "",
    shortDescription: p.short_description || "",
    price: fromMinor(Number(p.price_minor)),
    compareAtPrice: p.compare_at_price_minor === null ? null : fromMinor(Number(p.compare_at_price_minor)),
    sku: p.sku ?? null,
    stockQuantity: Number(p.stock_quantity),
    lowStockThreshold: Number(p.low_stock_threshold),
    status: p.status,
    approvalStatus: p.approval_status,
    rejectionReason: p.rejection_reason ?? null,
    isFeatured: Boolean(p.is_featured),
    deliveryInfo: p.delivery_info || "",
    brand: p.brand || "",
    specifications: parseSpecifications(p.specifications),
    soldCount: Number(p.sold_count || 0),
    ratingAvg: Number(p.rating_avg || 0),
    ratingCount: Number(p.rating_count || 0),
    createdAt: new Date(p.created_at).toISOString(),
    updatedAt: new Date(p.updated_at).toISOString(),
    images: images.rows.map((i) => ({ id: i.id, url: i.url, alt: i.alt || "", storagePath: i.storage_path ?? null })),
    variants: variants.rows.map((v) => ({
      id: v.id,
      option1Name: v.option1_name,
      option1Value: v.option1_value,
      option2Name: v.option2_name ?? null,
      option2Value: v.option2_value ?? null,
      price: v.price_minor === null ? null : fromMinor(Number(v.price_minor)),
      stockQuantity: Number(v.stock_quantity),
      sku: v.sku ?? null,
    })),
  };
}

/** Convert the dashboard JSON payload into the service-layer product input. */
export function toProductInput(body: any): ProductInput {
  const numOrNull = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    name: body.name,
    slug: body.slug,
    categoryId: body.categoryId,
    vendorId: body.vendorId ? String(body.vendorId) : null,
    description: body.description,
    shortDescription: body.shortDescription,
    price: numOrNull(body.price) ?? NaN,
    compareAtPrice: numOrNull(body.compareAtPrice),
    sku: body.sku,
    stockQuantity: body.stockQuantity,
    lowStockThreshold: body.lowStockThreshold,
    status: body.status,
    approvalStatus: body.approvalStatus,
    rejectionReason: body.rejectionReason,
    isFeatured: Boolean(body.isFeatured),
    deliveryInfo: body.deliveryInfo,
    brand: body.brand ? String(body.brand) : null,
    specifications: body.specifications !== undefined ? parseSpecifications(body.specifications) : undefined,
    images: Array.isArray(body.images)
      ? body.images.map((im: any) => ({ id: im.id ? String(im.id) : undefined, url: String(im.url || ""), alt: im.alt ? String(im.alt) : "", storagePath: im.storagePath ? String(im.storagePath) : null }))
      : [],
    variants: Array.isArray(body.variants)
      ? body.variants.map((v: any) => {
          const price = numOrNull(v.price);
          return {
            id: v.id ? String(v.id) : undefined,
            option1Name: String(v.option1Name || "Option"),
            option1Value: String(v.option1Value || ""),
            option2Name: v.option2Name ? String(v.option2Name) : null,
            option2Value: v.option2Value ? String(v.option2Value) : null,
            priceMinor: price === null ? null : Math.round(price * 100),
            stockQuantity: Number(v.stockQuantity) || 0,
            sku: v.sku ? String(v.sku) : null,
          };
        })
      : [],
  } as ProductInput;
}

export async function assertProductOwnership(q: Queryable, vendorId: string, productId: string): Promise<void> {
  const r = await q.query("SELECT vendor_id FROM products WHERE id = $1", [productId]);
  if (!r.rows[0]) throw new ApiError(404, "Product not found.");
  if (r.rows[0].vendor_id !== vendorId) throw new ApiError(403, "You can only manage products that belong to your store.");
}

/** Delete a product when it has never been ordered; otherwise archive it so order history stays intact. */
export async function deleteOrArchiveProduct(q: Queryable, productId: string): Promise<{ deleted: boolean; archived: boolean }> {
  const used = await q.query<{ c: number }>("SELECT count(*)::int AS c FROM order_items WHERE product_id = $1", [productId]);
  if (Number(used.rows[0]?.c ?? 0) > 0) {
    await q.query("UPDATE products SET status = 'archived', updated_at = now() WHERE id = $1", [productId]);
    return { deleted: false, archived: true };
  }
  await q.query("DELETE FROM products WHERE id = $1", [productId]);
  return { deleted: true, archived: false };
}
