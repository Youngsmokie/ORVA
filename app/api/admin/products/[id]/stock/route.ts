import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { adjustStock } from "@/lib/server/products";
import { getEditableProduct } from "@/lib/server/catalog-admin";
import { notify } from "@/lib/server/notify";

/** PATCH /api/admin/products/[id]/stock { variantId?, mode: 'set'|'adjust', quantity } */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const before = await getEditableProduct(db, String(id));
  if (!before) throw new ApiError(404, "Product not found.");
  const body = await readJson(req);
  const result = await db.tx((q) =>
    adjustStock(q, {
      productId: String(id),
      variantId: body.variantId ? String(body.variantId) : null,
      mode: body.mode === "set" ? "set" : "adjust",
      quantity: Number(body.quantity),
    }),
  );
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "product.stock_adjusted", entityType: "product", entityId: String(id), metadata: { ...result, variantId: body.variantId || null, mode: body.mode, quantity: body.quantity } });
  const product = await getEditableProduct(db, String(id));
  if (product && product.vendorId && product.stockQuantity <= product.lowStockThreshold) {
    await notify(db, { audience: "vendor", recipientId: product.vendorId, type: "low_stock", title: `Low stock — ${product.name}`, body: `ORVA adjusted stock for ${product.name}; ${product.stockQuantity} unit(s) remain.`, link: `/vendor/products/${product.id}` });
  }
  return jsonOk({ ...result, product, message: "Stock updated." });
});
