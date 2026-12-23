import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { upsertProduct } from "@/lib/server/products";
import { deleteOrArchiveProduct, getEditableProduct, toProductInput } from "@/lib/server/catalog-admin";
import { notify } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

async function load(id: string) {
  const db = await getDb();
  const product = await getEditableProduct(db, id);
  if (!product) throw new ApiError(404, "Product not found.");
  return { db, product };
}

/** GET /api/admin/products/[id] */
export const GET = route(async (_req, ctx) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const { id } = await ctx.params;
  const { db, product } = await load(String(id));
  const [cats, vendors] = await Promise.all([
    db.query("SELECT id, name, is_active FROM categories ORDER BY sort_order ASC"),
    db.query("SELECT id, business_name, status FROM vendors ORDER BY business_name ASC"),
  ]);
  return jsonOk({ product, categories: cats.rows, vendors: vendors.rows.map((v) => ({ id: v.id, name: v.business_name, status: v.status })) });
}, { csrf: false });

/** PATCH /api/admin/products/[id] — full update. */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  await load(String(id));
  const body = await readJson(req);
  const input = toProductInput(body);
  const db = await getDb();
  const result = await db.tx((q) => upsertProduct(q, input, { actorType: "admin", productId: String(id) }));
  await db.query("UPDATE products SET updated_at = now() WHERE id = $1", [String(id)]);
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "product.updated", entityType: "product", entityId: String(id), metadata: { name: input.name, status: result.status, approval: result.approvalStatus } });
  if (input.vendorId) {
    const approved = result.status === "published" && result.approvalStatus === "approved";
    await notify(db, {
      audience: "vendor",
      recipientId: input.vendorId,
      type: approved ? "product_approved" : "product_updated_by_orva",
      title: approved ? `Your listing is live — ${input.name}` : `ORVA updated your listing — ${input.name}`,
      body: approved ? "It is now visible to shoppers on ORVA." : "The ORVA team made changes to this product in your store.",
      link: `/vendor/products/${id}`,
    });
  }
  return jsonOk({ product: result, message: "Product updated." });
});

/** DELETE /api/admin/products/[id] */
export const DELETE = route(async (_req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const { db, product } = await load(String(id));
  const res = await deleteOrArchiveProduct(db, String(id));
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: res.deleted ? "product.deleted" : "product.archived", entityType: "product", entityId: String(id), metadata: { name: product.name } });
  return jsonOk({ ...res, message: res.deleted ? "Product deleted." : "Product has order history and was archived instead of deleted." });
});
