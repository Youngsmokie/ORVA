import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { setProductFlags } from "@/lib/server/products";
import { notify } from "@/lib/server/notify";

/** PATCH /api/admin/products/[id]/flags { status?, approvalStatus?, isFeatured?, rejectionReason? } */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const body = await readJson(req);
  const db = await getDb();
  const before = (await db.query("SELECT name, vendor_id, status, approval_status FROM products WHERE id = $1", [String(id)])).rows[0];
  if (!before) throw new ApiError(404, "Product not found.");
  await setProductFlags(db, String(id), {
    status: body.status !== undefined ? String(body.status) : undefined,
    approvalStatus: body.approvalStatus !== undefined ? String(body.approvalStatus) : undefined,
    isFeatured: body.isFeatured !== undefined ? Boolean(body.isFeatured) : undefined,
    rejectionReason: body.rejectionReason !== undefined ? String(body.rejectionReason || "") || null : undefined,
  });
  const after = (await db.query("SELECT name, vendor_id, status, approval_status, is_featured, rejection_reason FROM products WHERE id = $1", [String(id)])).rows[0];
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "product.flags_updated", entityType: "product", entityId: String(id), metadata: { before: { status: before.status, approval: before.approval_status }, after: { status: after.status, approval: after.approval_status, featured: after.is_featured } } });
  if (after.vendor_id) {
    const becameApproved = after.status === "published" && after.approval_status === "approved" && before.approval_status !== "approved";
    const becameRejected = after.approval_status === "rejected" && before.approval_status !== "rejected";
    const unpublished = after.status !== "published" && before.status === "published";
    if (becameApproved) await notify(db, { audience: "vendor", recipientId: after.vendor_id, type: "product_approved", title: `Your listing is live — ${after.name}`, body: "ORVA approved your listing. It is now visible to shoppers.", link: `/vendor/products/${id}` });
    if (becameRejected) await notify(db, { audience: "vendor", recipientId: after.vendor_id, type: "product_rejected", title: `Listing needs changes — ${after.name}`, body: `ORVA did not approve this listing: ${after.rejection_reason || "See the listing for details."}`, link: `/vendor/products/${id}` });
    if (unpublished && after.approval_status === "approved") await notify(db, { audience: "vendor", recipientId: after.vendor_id, type: "product_unpublished", title: `Listing hidden — ${after.name}`, body: "ORVA moved this listing back to draft, so it is hidden from shoppers.", link: `/vendor/products/${id}` });
  }
  return jsonOk({
    product: { id: id, status: after.status, approvalStatus: after.approval_status, isFeatured: Boolean(after.is_featured), rejectionReason: after.rejection_reason },
    message: after.approval_status === "rejected" ? "Listing rejected — the vendor was notified." : after.status === "published" && after.approval_status === "approved" ? "Listing is live." : "Product updated.",
  });
});
