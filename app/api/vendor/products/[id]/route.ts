import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireApprovedVendor, audit } from "@/lib/server/auth";
import { upsertProduct } from "@/lib/server/products";
import { assertProductOwnership, deleteOrArchiveProduct, getEditableProduct, toProductInput } from "@/lib/server/catalog-admin";
import { notifyAdmins } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

/** GET /api/vendor/products/[id] */
export const GET = route(async (_req, ctx) => {
  const vendor = await requireApprovedVendor();
  const { id } = await ctx.params;
  const db = await getDb();
  const product = await getEditableProduct(db, String(id));
  if (!product) throw new ApiError(404, "Product not found.");
  if (product.vendorId !== vendor.id) throw new ApiError(403, "You can only manage products that belong to your store.");
  return jsonOk({ product });
}, { csrf: false });

/** PATCH /api/vendor/products/[id] — update an own listing. */
export const PATCH = route(async (req, ctx) => {
  const vendor = await requireApprovedVendor();
  const { id } = await ctx.params;
  const db = await getDb();
  await assertProductOwnership(db, vendor.id, String(id));
  const body = await readJson(req);
  const input = toProductInput(body);
  input.vendorId = vendor.id;
  delete input.isFeatured;
  delete input.approvalStatus;
  delete input.rejectionReason;
  input.status = body.status === "draft" ? "draft" : "published";
  const result = await db.tx((q) => upsertProduct(q, input, { actorType: "vendor", vendorId: vendor.id, productId: String(id) }));
  await db.query("UPDATE products SET updated_at = now() WHERE id = $1", [String(id)]).catch(() => undefined);
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "product.updated", entityType: "product", entityId: String(id), metadata: { name: input.name, status: result.status, approval: result.approvalStatus } });
  if (result.approvalStatus === "pending") {
    await notifyAdmins(db, {
      type: "product_submitted",
      title: `Listing awaiting approval — ${input.name}`,
      body: `${vendor.business_name} submitted “${input.name}” for review.`,
      link: `/admin/products/${id}`,
      roles: ["super_admin", "admin"],
      data: { productId: id },
    });
  }
  return jsonOk({
    product: { id: result.id, slug: result.slug, status: result.status, approvalStatus: result.approvalStatus },
    message: result.approvalStatus === "pending" ? "Listing submitted. It will go live once ORVA approves it." : "Changes saved.",
  });
});

/** DELETE /api/vendor/products/[id] — delete if never ordered, otherwise archive. */
export const DELETE = route(async (_req, ctx) => {
  const vendor = await requireApprovedVendor();
  const { id } = await ctx.params;
  const db = await getDb();
  await assertProductOwnership(db, vendor.id, String(id));
  const res = await deleteOrArchiveProduct(db, String(id));
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: res.deleted ? "product.deleted" : "product.archived", entityType: "product", entityId: String(id) });
  return jsonOk({ ...res, message: res.deleted ? "Product deleted." : "This product appears in past orders, so it was archived instead of deleted." });
});
