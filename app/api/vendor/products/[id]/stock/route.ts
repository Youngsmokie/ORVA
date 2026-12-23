import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireApprovedVendor, audit } from "@/lib/server/auth";
import { adjustStock } from "@/lib/server/products";
import { assertProductOwnership, getEditableProduct } from "@/lib/server/catalog-admin";
import { notify } from "@/lib/server/notify";

/** PATCH /api/vendor/products/[id]/stock { variantId?, mode: 'set'|'adjust', quantity } */
export const PATCH = route(async (req, ctx) => {
  const vendor = await requireApprovedVendor();
  const { id } = await ctx.params;
  const db = await getDb();
  await assertProductOwnership(db, vendor.id, String(id));
  const body = await readJson(req);
  const result = await db.tx((q) =>
    adjustStock(q, {
      productId: String(id),
      variantId: body.variantId ? String(body.variantId) : null,
      mode: body.mode === "set" ? "set" : "adjust",
      quantity: Number(body.quantity),
    }),
  );
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "product.stock_adjusted", entityType: "product", entityId: String(id), metadata: { ...result, variantId: body.variantId || null, mode: body.mode, quantity: body.quantity } });
  const product = await getEditableProduct(db, String(id));
  if (product && product.stockQuantity <= product.lowStockThreshold) {
    await notify(db, {
      audience: "vendor",
      recipientId: vendor.id,
      type: "low_stock",
      title: `Low stock — ${product.name}`,
      body: `${product.name} has ${product.stockQuantity} unit${product.stockQuantity === 1 ? "" : "s"} left. Restock soon so customers can keep ordering.`,
      link: `/vendor/products/${product.id}`,
    });
  }
  return jsonOk({ ...result, product, message: "Stock updated." });
});
