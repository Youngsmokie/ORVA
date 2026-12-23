import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { upsertProduct } from "@/lib/server/products";
import { toProductInput } from "@/lib/server/catalog-admin";
import { notify } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

/** GET /api/admin/products?q=&status=&approval=&vendorId=&categoryId=&stock=low|out|pending */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where: string[] = ["1=1"];
  const params: any[] = [];
  const q = (sp.get("q") || "").trim();
  if (q) {
    params.push(`%${q.slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(p.name ILIKE $${params.length} OR p.slug ILIKE $${params.length} OR p.sku ILIKE $${params.length})`);
  }
  if (sp.get("status") && ["draft", "published", "archived"].includes(sp.get("status")!)) {
    params.push(sp.get("status"));
    where.push(`p.status = $${params.length}`);
  }
  if (sp.get("approval") && ["pending", "approved", "rejected"].includes(sp.get("approval")!)) {
    params.push(sp.get("approval"));
    where.push(`p.approval_status = $${params.length}`);
  }
  if (sp.get("vendorId") === "orva") where.push("p.vendor_id IS NULL");
  else if (sp.get("vendorId")) {
    params.push(sp.get("vendorId"));
    where.push(`p.vendor_id = $${params.length}`);
  }
  if (sp.get("categoryId")) {
    params.push(sp.get("categoryId"));
    where.push(`p.category_id = $${params.length}`);
  }
  if (sp.get("stock") === "low") where.push("p.stock_quantity > 0 AND p.stock_quantity <= p.low_stock_threshold");
  if (sp.get("stock") === "out") where.push("p.stock_quantity <= 0");
  if (sp.get("stock") === "pending") where.push("p.approval_status = 'pending'");

  const rows = await db.query(
    `SELECT p.id, p.name, p.slug, p.price_minor, p.compare_at_price_minor, p.stock_quantity, p.low_stock_threshold, p.status, p.approval_status,
            p.rejection_reason, p.is_featured, p.sold_count, p.updated_at, p.rating_avg,
            c.name AS category_name, c.id AS category_id, v.business_name AS vendor_name, v.id AS vendor_id, v.status AS vendor_status,
            (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url,
            (SELECT count(*)::int FROM product_variants pv WHERE pv.product_id = p.id) AS variant_count
     FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN vendors v ON v.id = p.vendor_id
     WHERE ${where.join(" AND ")} ORDER BY (p.approval_status = 'pending') DESC, p.updated_at DESC LIMIT 300`,
    params,
  );
  const [cats, vendors] = await Promise.all([
    db.query("SELECT id, name FROM categories ORDER BY sort_order ASC"),
    db.query("SELECT id, business_name, status FROM vendors ORDER BY business_name ASC"),
  ]);
  const counts = await db.query(
    `SELECT count(*) FILTER (WHERE approval_status = 'pending')::int AS pending,
            count(*) FILTER (WHERE stock_quantity <= 0)::int AS out_of_stock,
            count(*) FILTER (WHERE stock_quantity > 0 AND stock_quantity <= low_stock_threshold)::int AS low_stock,
            count(*)::int AS total FROM products`,
  );
  return jsonOk({
    products: rows.rows.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      priceMinor: Number(p.price_minor),
      compareAtPriceMinor: p.compare_at_price_minor === null ? null : Number(p.compare_at_price_minor),
      stockQuantity: Number(p.stock_quantity),
      lowStockThreshold: Number(p.low_stock_threshold),
      status: p.status,
      approvalStatus: p.approval_status,
      rejectionReason: p.rejection_reason,
      isFeatured: Boolean(p.is_featured),
      soldCount: Number(p.sold_count),
      ratingAvg: Number(p.rating_avg || 0),
      updatedAt: new Date(p.updated_at).toISOString(),
      categoryName: p.category_name,
      categoryId: p.category_id,
      vendorId: p.vendor_id,
      vendorName: p.vendor_name,
      vendorStatus: p.vendor_status,
      imageUrl: p.image_url,
      variantCount: Number(p.variant_count || 0),
    })),
    categories: cats.rows,
    vendors: vendors.rows.map((v) => ({ id: v.id, name: v.business_name, status: v.status })),
    counts: { pending: Number(counts.rows[0]?.pending || 0), outOfStock: Number(counts.rows[0]?.out_of_stock || 0), lowStock: Number(counts.rows[0]?.low_stock || 0), total: Number(counts.rows[0]?.total || 0) },
  });
}, { csrf: false });

/** POST /api/admin/products — create a product (ORVA-owned when vendorId is empty). */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  const input = toProductInput(body);
  if (input.status === "published" && input.approvalStatus === undefined) input.approvalStatus = "approved";
  const db = await getDb();
  const result = await db.tx((q) => upsertProduct(q, input, { actorType: "admin", productId: null }));
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "product.created", entityType: "product", entityId: result.id, metadata: { name: input.name, status: result.status, vendorId: input.vendorId || null } });
  if (input.vendorId) {
    await notify(db, { audience: "vendor", recipientId: input.vendorId, type: "product_created_by_orva", title: "ORVA added a product to your store", body: `“${input.name}” was created by the ORVA team in your store.`, link: `/vendor/products/${result.id}` });
  }
  return jsonOk({ product: result, message: "Product created." }, 201);
});
