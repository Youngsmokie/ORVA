import "server-only";
import type { Queryable } from "./db";
import { discountPercent, type ProductSpec } from "../shared";

export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  shortDescription: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  vendorId: string | null;
  vendorName: string | null;
  vendorSlug: string | null;
  isOrva: boolean;
  priceMinor: number;
  compareAtPriceMinor: number | null;
  discountPercent: number;
  imageUrl: string | null;
  stockQuantity: number;
  inStock: boolean;
  lowStock: boolean;
  ratingAvg: number;
  ratingCount: number;
  soldCount: number;
  isFeatured: boolean;
  isNew: boolean;
  status: string;
  approvalStatus: string;
  createdAt: string;
  /** Number of active variations (sizes, colours, …) available for this product. */
  variantCount: number;
};

export type ProductVariant = {
  id: string;
  option1Name: string;
  option1Value: string;
  option2Name: string | null;
  option2Value: string | null;
  priceMinor: number | null;
  stockQuantity: number;
  sku: string | null;
  isActive: boolean;
};

export type ProductImage = { id: string; url: string; alt: string | null; sortOrder: number };

export type ProductDetail = ProductCard & {
  description: string;
  sku: string | null;
  deliveryInfo: string;
  brand: string | null;
  specifications: ProductSpec[];
  lowStockThreshold: number;
  images: ProductImage[];
  variants: ProductVariant[];
  vendor: {
    id: string;
    name: string;
    slug: string;
    description: string;
    location: string;
    logoUrl: string | null;
    memberSince: string;
    productCount: number;
  } | null;
  reviews: ProductReview[];
  ratingBreakdown: Record<number, number>;
  related: ProductCard[];
};

export type ProductReview = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  customerName: string;
  verified: boolean;
  vendorReply: string | null;
  vendorReplyAt: string | null;
  createdAt: string;
};

export type CategoryDTO = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  productCount: number;
  sortOrder: number;
  isActive?: boolean;
};

const NEW_WINDOW_DAYS = 45;

const CARD_SELECT = `
  SELECT p.id, p.slug, p.name, p.short_description, p.category_id, p.vendor_id, p.price_minor, p.compare_at_price_minor,
         p.stock_quantity, p.low_stock_threshold, p.rating_avg, p.rating_count, p.sold_count, p.is_featured, p.status,
         p.approval_status, p.created_at, c.name AS category_name, c.slug AS category_slug,
         v.business_name AS vendor_name, v.slug AS vendor_slug,
         (SELECT count(*)::int FROM product_variants pv WHERE pv.product_id = p.id AND pv.is_active = TRUE) AS variant_count,
         (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order ASC, pi.created_at ASC LIMIT 1) AS image_url
  FROM products p
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN vendors v ON v.id = p.vendor_id
`;

const PUBLIC_WHERE = `p.status = 'published' AND p.approval_status = 'approved' AND c.is_active = TRUE AND (p.vendor_id IS NULL OR v.status = 'approved')`;

export function mapProductCard(r: any): ProductCard {
  const priceMinor = Number(r.price_minor);
  const compare = r.compare_at_price_minor === null || r.compare_at_price_minor === undefined ? null : Number(r.compare_at_price_minor);
  const created = new Date(r.created_at).getTime();
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    shortDescription: r.short_description || "",
    categoryId: r.category_id,
    categoryName: r.category_name,
    categorySlug: r.category_slug,
    vendorId: r.vendor_id ?? null,
    vendorName: r.vendor_name ?? null,
    vendorSlug: r.vendor_slug ?? null,
    isOrva: !r.vendor_id,
    priceMinor,
    compareAtPriceMinor: compare,
    discountPercent: discountPercent(priceMinor, compare),
    imageUrl: r.image_url ?? null,
    stockQuantity: Number(r.stock_quantity),
    inStock: Number(r.stock_quantity) > 0,
    lowStock: Number(r.stock_quantity) > 0 && Number(r.stock_quantity) <= Number(r.low_stock_threshold ?? 5),
    ratingAvg: Math.round(Number(r.rating_avg || 0) * 10) / 10,
    ratingCount: Number(r.rating_count || 0),
    soldCount: Number(r.sold_count || 0),
    isFeatured: Boolean(r.is_featured),
    isNew: Date.now() - created < NEW_WINDOW_DAYS * 86400_000,
    status: r.status,
    approvalStatus: r.approval_status,
    createdAt: new Date(r.created_at).toISOString(),
    variantCount: Number(r.variant_count ?? 0),
  };
}

export type ProductQuery = {
  q?: string;
  category?: string;
  vendorId?: string;
  vendorSlug?: string;
  minMinor?: number;
  maxMinor?: number;
  sort?: "popular" | "newest" | "price_asc" | "price_desc" | "rating" | "discount";
  onSale?: boolean;
  featured?: boolean;
  newOnly?: boolean;
  bestSellers?: boolean;
  /** Only products that are in stock. */
  inStock?: boolean;
  /** Minimum average rating (e.g. 4 = 4★ & up). */
  minRating?: number;
  /** Only products offered by approved third-party vendors. */
  vendorOnly?: boolean;
  limit?: number;
  offset?: number;
  page?: number;
};

export async function listProducts(db: Queryable, query: ProductQuery = {}): Promise<{ items: ProductCard[]; total: number; page: number; pages: number; limit: number }> {
  const where: string[] = [PUBLIC_WHERE];
  const params: any[] = [];
  const add = (cond: string, val: any) => {
    params.push(val);
    where.push(cond.replace("?", `$${params.length}`));
  };
  if (query.q) {
    const kw = `%${String(query.q).trim().slice(0, 80).replace(/[%_]/g, "")}%`;
    params.push(kw);
    const n = `$${params.length}`;
    where.push(`(p.name ILIKE ${n} OR p.short_description ILIKE ${n} OR p.description ILIKE ${n} OR c.name ILIKE ${n} OR v.business_name ILIKE ${n})`);
  }
  if (query.category) add("c.slug = ?", query.category);
  if (query.vendorId) add("p.vendor_id = ?", query.vendorId);
  if (query.vendorSlug) add("v.slug = ?", query.vendorSlug);
  if (typeof query.minMinor === "number" && query.minMinor > 0) add("p.price_minor >= ?", Math.round(query.minMinor));
  if (typeof query.maxMinor === "number" && query.maxMinor > 0) add("p.price_minor <= ?", Math.round(query.maxMinor));
  if (query.onSale) where.push("p.compare_at_price_minor IS NOT NULL AND p.compare_at_price_minor > p.price_minor");
  if (query.featured) where.push("p.is_featured = TRUE");
  if (query.newOnly) where.push(`p.created_at > now() - interval '${NEW_WINDOW_DAYS} days'`);
  if (query.bestSellers) where.push("p.sold_count > 0");
  if (query.inStock) where.push("p.stock_quantity > 0");
  if (query.minRating && query.minRating > 0) add("p.rating_avg >= ?", Number(query.minRating));
  if (query.vendorOnly) where.push("p.vendor_id IS NOT NULL");

  let orderBy = "p.sold_count DESC, p.rating_avg DESC, p.created_at DESC";
  switch (query.sort) {
    case "newest":
      orderBy = "p.created_at DESC";
      break;
    case "price_asc":
      orderBy = "p.price_minor ASC, p.created_at DESC";
      break;
    case "price_desc":
      orderBy = "p.price_minor DESC, p.created_at DESC";
      break;
    case "rating":
      orderBy = "p.rating_avg DESC, p.rating_count DESC";
      break;
    case "discount":
      orderBy = "(COALESCE(p.compare_at_price_minor, p.price_minor) - p.price_minor)::float / GREATEST(COALESCE(p.compare_at_price_minor, p.price_minor), 1) DESC, p.created_at DESC";
      break;
    case "popular":
      orderBy = "p.sold_count DESC, p.rating_avg DESC, p.created_at DESC";
      break;
  }

  const limit = Math.min(Math.max(Number(query.limit) || 12, 1), 48);
  const page = Math.max(Number(query.page) || 1, 1);
  const offset = query.offset !== undefined ? Math.max(Number(query.offset) || 0, 0) : (page - 1) * limit;

  const countRes = await db.query<{ c: number }>(
    `SELECT count(*)::int AS c FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN vendors v ON v.id = p.vendor_id WHERE ${where.join(" AND ")}`,
    params,
  );
  const total = Number(countRes.rows[0]?.c ?? 0);
  const rows = await db.query(
    `${CARD_SELECT} WHERE ${where.join(" AND ")} ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`,
    params,
  );
  return { items: rows.rows.map(mapProductCard), total, page, pages: Math.max(1, Math.ceil(total / limit)), limit };
}

export async function getCategories(db: Queryable, opts: { activeOnly?: boolean } = {}): Promise<CategoryDTO[]> {
  const active = opts.activeOnly !== false;
  const rows = await db.query(
    `SELECT c.id, c.name, c.slug, c.description, c.sort_order, c.is_active,
            COALESCE(c.image_url, (
              SELECT pi.url FROM products p JOIN product_images pi ON pi.product_id = p.id
              WHERE p.category_id = c.id AND p.status = 'published' AND p.approval_status = 'approved'
              ORDER BY p.is_featured DESC, p.sold_count DESC, pi.sort_order ASC LIMIT 1
            )) AS image_url,
            (SELECT count(*)::int FROM products p LEFT JOIN vendors v ON v.id = p.vendor_id
             WHERE p.category_id = c.id AND p.status = 'published' AND p.approval_status = 'approved' AND (p.vendor_id IS NULL OR v.status = 'approved')) AS product_count
     FROM categories c
     ${active ? "WHERE c.is_active = TRUE" : ""}
     ORDER BY c.sort_order ASC, c.name ASC`,
  );
  return rows.rows.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    description: r.description,
    imageUrl: r.image_url,
    productCount: Number(r.product_count || 0),
    sortOrder: Number(r.sort_order || 0),
    isActive: Boolean(r.is_active),
  }));
}

export async function getProductBySlug(db: Queryable, slug: string): Promise<ProductDetail | null> {
  const res = await db.query(
    `${CARD_SELECT} WHERE p.slug = $1 AND ${PUBLIC_WHERE}`,
    [slug],
  );
  if (!res.rows[0]) return null;
  return enrichProduct(db, res.rows[0]);
}

export async function getProductDetailById(db: Queryable, id: string): Promise<ProductDetail | null> {
  const res = await db.query(`${CARD_SELECT} WHERE p.id = $1 AND ${PUBLIC_WHERE}`, [id]);
  if (!res.rows[0]) return null;
  return enrichProduct(db, res.rows[0]);
}

async function enrichProduct(db: Queryable, row: any): Promise<ProductDetail> {
  const card = mapProductCard(row);
  const extra = await db.query(
    "SELECT description, sku, delivery_info, low_stock_threshold, brand, specifications FROM products WHERE id = $1",
    [card.id],
  );
  const ex = extra.rows[0] ?? {};
  const [images, variants, reviews, vendor] = await Promise.all([
    db.query("SELECT id, url, alt, sort_order FROM product_images WHERE product_id = $1 ORDER BY sort_order ASC, created_at ASC", [card.id]),
    db.query("SELECT * FROM product_variants WHERE product_id = $1 AND is_active = TRUE ORDER BY sort_order ASC, created_at ASC", [card.id]),
    db.query(
      `SELECT r.id, r.rating, r.title, r.body, r.vendor_reply, r.vendor_reply_at, r.created_at, r.order_item_id,
              cu.first_name AS customer_first_name
       FROM reviews r JOIN customers cu ON cu.id = r.customer_id
       WHERE r.product_id = $1 AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 60`,
      [card.id],
    ),
    card.vendorId ? getPublicVendorById(db, card.vendorId) : Promise.resolve(null),
  ]);
  const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews.rows) breakdown[Number(r.rating)] = (breakdown[Number(r.rating)] || 0) + 1;
  // Related products: same category first, then the same vendor's other pieces, then popular picks.
  const sameCategory = await db.query(
    `${CARD_SELECT} WHERE ${PUBLIC_WHERE} AND p.category_id = $1 AND p.id <> $2 ORDER BY p.sold_count DESC, p.created_at DESC LIMIT 8`,
    [card.categoryId, card.id],
  );
  const relatedRows: any[] = [...sameCategory.rows];
  const seen = new Set<string>([card.id, ...relatedRows.map((r) => String(r.id))]);
  if (relatedRows.length < 8 && card.vendorId) {
    const sameVendor = await db.query(
      `${CARD_SELECT} WHERE ${PUBLIC_WHERE} AND p.vendor_id = $1 AND p.id <> $2 ORDER BY p.sold_count DESC, p.created_at DESC LIMIT 8`,
      [card.vendorId, card.id],
    );
    for (const r of sameVendor.rows) {
      if (relatedRows.length >= 8) break;
      if (seen.has(String(r.id))) continue;
      relatedRows.push(r);
      seen.add(String(r.id));
    }
  }
  if (relatedRows.length < 8) {
    const popular = await db.query(
      `${CARD_SELECT} WHERE ${PUBLIC_WHERE} AND p.id <> $1 AND p.category_id <> $2 ORDER BY p.sold_count DESC, p.rating_avg DESC, p.created_at DESC LIMIT 12`,
      [card.id, card.categoryId],
    );
    for (const r of popular.rows) {
      if (relatedRows.length >= 8) break;
      if (seen.has(String(r.id))) continue;
      relatedRows.push(r);
      seen.add(String(r.id));
    }
  }
  return {
    ...card,
    description: ex.description || "",
    sku: ex.sku || null,
    deliveryInfo: ex.delivery_info || "",
    brand: ex.brand || null,
    specifications: parseSpecList(ex.specifications),
    lowStockThreshold: Number(ex.low_stock_threshold || 5),
    images: images.rows.length
      ? images.rows.map((i) => ({ id: i.id, url: i.url, alt: i.alt, sortOrder: Number(i.sort_order) }))
      : card.imageUrl
        ? [{ id: "primary", url: card.imageUrl, alt: card.name, sortOrder: 0 }]
        : [],
    variants: variants.rows.map((v) => ({
      id: v.id,
      option1Name: v.option1_name,
      option1Value: v.option1_value,
      option2Name: v.option2_name,
      option2Value: v.option2_value,
      priceMinor: v.price_minor === null ? null : Number(v.price_minor),
      stockQuantity: Number(v.stock_quantity),
      sku: v.sku,
      isActive: Boolean(v.is_active),
    })),
    vendor,
    reviews: reviews.rows.map((r) => ({
      id: r.id,
      rating: Number(r.rating),
      title: r.title,
      body: r.body,
      customerName: `${r.customer_first_name || "Customer"} ${""}`.trim(),
      verified: Boolean(r.order_item_id),
      vendorReply: r.vendor_reply,
      vendorReplyAt: r.vendor_reply_at ? new Date(r.vendor_reply_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    })),
    ratingBreakdown: breakdown,
    related: relatedRows.map(mapProductCard),
  };
}

/** Read a JSONB specifications column (pg returns an array, PGlite may return a JSON string). */
function parseSpecList(raw: unknown): ProductSpec[] {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      data = [];
    }
  }
  if (!Array.isArray(data)) return [];
  return data
    .map((r: any) => ({ label: String(r?.label ?? "").trim(), value: String(r?.value ?? "").trim() }))
    .filter((r) => r.label && r.value);
}

export async function getPublicVendorById(db: Queryable, vendorId: string) {
  const r = await db.query(
    `SELECT v.id, v.business_name, v.slug, v.description, v.location, v.logo_url, v.created_at,
            (SELECT count(*)::int FROM products p WHERE p.vendor_id = v.id AND p.status = 'published' AND p.approval_status = 'approved') AS product_count
     FROM vendors v WHERE v.id = $1 AND v.status = 'approved'`,
    [vendorId],
  );
  if (!r.rows[0]) return null;
  const v = r.rows[0];
  return {
    id: v.id,
    name: v.business_name,
    slug: v.slug,
    description: v.description || "",
    location: v.location || "",
    logoUrl: v.logo_url || null,
    memberSince: new Date(v.created_at).toISOString(),
    productCount: Number(v.product_count || 0),
  };
}

export async function getPublicVendors(db: Queryable, limit = 12) {
  const r = await db.query(
    `SELECT v.id, v.business_name, v.slug, v.description, v.location, v.logo_url, v.created_at, v.business_category,
            (SELECT count(*)::int FROM products p WHERE p.vendor_id = v.id AND p.status = 'published' AND p.approval_status = 'approved') AS product_count,
            (SELECT pi.url FROM products p JOIN product_images pi ON pi.product_id = p.id
              WHERE p.vendor_id = v.id AND p.status = 'published' AND p.approval_status = 'approved'
              ORDER BY p.sold_count DESC, pi.sort_order ASC LIMIT 1) AS cover_image
     FROM vendors v WHERE v.status = 'approved'
     ORDER BY product_count DESC, v.created_at ASC LIMIT ${Math.min(Math.max(limit, 1), 50)}`,
  );
  return r.rows
    .filter((v) => Number(v.product_count) > 0)
    .map((v) => ({
      id: v.id,
      name: v.business_name,
      slug: v.slug,
      description: v.description || "",
      location: v.location || "",
      logoUrl: v.logo_url || null,
      category: v.business_category,
      productCount: Number(v.product_count || 0),
      coverImage: v.cover_image || null,
      memberSince: new Date(v.created_at).toISOString(),
    }));
}

export async function getHomeData(db: Queryable) {
  const [categories, featured, newArrivals, bestSellers, offers, recommended, vendorsRes, testimonialsRes, countsRes] = await Promise.all([
    getCategories(db),
    listProducts(db, { featured: true, sort: "popular", limit: 8 }),
    listProducts(db, { newOnly: true, sort: "newest", limit: 8 }),
    listProducts(db, { bestSellers: true, sort: "popular", limit: 8 }),
    listProducts(db, { onSale: true, sort: "discount", limit: 4 }),
    listProducts(db, { sort: "rating", limit: 8 }),
    getPublicVendors(db, 6),
    db.query(
      `SELECT r.id, r.rating, r.title, r.body, r.created_at, cu.first_name, cu.last_name, p.name AS product_name, p.slug AS product_slug
       FROM reviews r JOIN customers cu ON cu.id = r.customer_id JOIN products p ON p.id = r.product_id
       WHERE r.status = 'published' AND r.rating >= 4 AND p.status = 'published' AND p.approval_status = 'approved'
       ORDER BY r.created_at DESC LIMIT 6`,
    ),
    db.query(
      `SELECT (SELECT count(*)::int FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN vendors v ON v.id = p.vendor_id WHERE ${PUBLIC_WHERE}) AS products,
              (SELECT count(*)::int FROM vendors WHERE status = 'approved') AS vendors,
              (SELECT count(*)::int FROM categories WHERE is_active = TRUE) AS categories`,
    ),
  ]);
  return {
    categories,
    featured: featured.items,
    newArrivals: newArrivals.items,
    bestSellers: bestSellers.items,
    offers: offers.items,
    recommended: recommended.items,
    vendors: vendorsRes,
    testimonials: testimonialsRes.rows.map((t) => ({
      id: t.id,
      rating: Number(t.rating),
      title: t.title,
      body: t.body,
      customerName: `${t.first_name || "Customer"} ${(t.last_name || "").slice(0, 1)}.`.trim(),
      productName: t.product_name,
      productSlug: t.product_slug,
      createdAt: new Date(t.created_at).toISOString(),
    })),
    counts: {
      products: Number(countsRes.rows[0]?.products || 0),
      vendors: Number(countsRes.rows[0]?.vendors || 0),
      categories: Number(countsRes.rows[0]?.categories || 0),
    },
  };
}

export type HomeData = Awaited<ReturnType<typeof getHomeData>>;

export async function getVendorStorefront(db: Queryable, slug: string) {
  const vendor = await getPublicVendors(db, 50).then((list) => list.find((v) => v.slug === slug) ?? null);
  if (!vendor) return null;
  const full = await getPublicVendorById(db, vendor.id);
  if (!full) return null;
  const products = await listProducts(db, { vendorId: vendor.id, sort: "popular", limit: 48 });
  return { vendor: { ...full, category: vendor.category, coverImage: vendor.coverImage }, products: products.items };
}

/** Recompute a product's cached rating fields from published reviews. */
export async function refreshProductRating(q: Queryable, productId: string): Promise<void> {
  await q.query(
    `UPDATE products SET
       rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE product_id = $1 AND status = 'published'), 0),
       rating_count = (SELECT count(*)::int FROM reviews WHERE product_id = $1 AND status = 'published')
     WHERE id = $1`,
    [productId],
  );
}
