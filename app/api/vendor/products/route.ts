import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireApprovedVendor, audit } from "@/lib/server/auth";
import { upsertProduct } from "@/lib/server/products";
import { toProductInput } from "@/lib/server/catalog-admin";
import { notifyAdmins } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

/** GET /api/vendor/products — every product in the signed-in vendor's store. */
export const GET = route(async (req) => {
  const vendor = await requireApprovedVendor();
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["p.vendor_id = $1"];
  const params: any[] = [vendor.id];
  const q = (sp.get("q") || "").trim();
  if (q) {
    params.push(`%${q.slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`p.name ILIKE $${params.length}`);
  }
  if (sp.get("status") && ["draft", "published", "archived"].includes(sp.get("status")!)) {
    params.push(sp.get("status"));
    where.push(`p.status = $${params.length}`);
  }
  if (sp.get("approval") && ["pending", "approved", "rejected"].includes(sp.get("approval")!)) {
    params.push(sp.get("approval"));
    where.push(`p.approval_status = $${params.length}`);
  }
  const rows = await db.query(
    `SELECT p.id, p.name, p.slug, p.price_minor, p.compare_at_price_minor, p.stock_quantity, p.low_stock_threshold, p.status, p.approval_status,
            p.rejection_reason, p.is_featured, p.sold_count, p.updated_at, c.name AS category_name, c.id AS category_id,
            (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.sort_order LIMIT 1) AS image_url,
            (SELECT count(*)::int FROM product_variants pv WHERE pv.product_id = p.id) AS variant_count
     FROM products p JOIN categories c ON c.id = p.category_id WHERE ${where.join(" AND ")} ORDER BY p.updated_at DESC LIMIT 200`,
    params,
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
      updatedAt: new Date(p.updated_at).toISOString(),
      categoryName: p.category_name,
      categoryId: p.category_id,
      imageUrl: p.image_url,
      variantCount: Number(p.variant_count || 0),
    })),
  });
}, { csrf: false });

/** POST /api/vendor/products — create a listing (submitted to ORVA for approval). */
export const POST = route(async (req) => {
  const vendor = await requireApprovedVendor();
  const body = await readJson(req);
  const input = toProductInput(body);
  // Vendors can never self-approve, self-feature or assign a store.
  input.vendorId = vendor.id;
  delete input.isFeatured;
  delete input.approvalStatus;
  delete input.rejectionReason;
  input.status = body.status === "draft" ? "draft" : "published";
  const db = await getDb();
  const result = await db.tx((q) => upsertProduct(q, input, { actorType: "vendor", vendorId: vendor.id, productId: null }));
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "product.created", entityType: "product", entityId: result.id, metadata: { name: input.name, status: result.status } });
  if (result.approvalStatus === "pending") {
    await notifyAdmins(db, {
      type: "product_submitted",
      title: `New listing awaiting approval — ${input.name}`,
      body: `${vendor.business_name} submitted “${input.name}” for review.`,
      link: `/admin/products/${result.id}`,
      roles: ["super_admin", "admin"],
      data: { productId: result.id },
    });
  }
  return jsonOk(
    {
      product: { id: result.id, slug: result.slug, status: result.status, approvalStatus: result.approvalStatus },
      message: result.approvalStatus === "pending" ? "Listing submitted. It will go live once ORVA approves it." : "Product saved.",
    },
    201,
  );
});
