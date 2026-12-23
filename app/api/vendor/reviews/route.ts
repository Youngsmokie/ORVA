import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireVendor, audit } from "@/lib/server/auth";
import { str } from "@/lib/shared";

export const dynamic = "force-dynamic";

/** GET /api/vendor/reviews — reviews for the vendor's products, with reply state. */
export const GET = route(async () => {
  const vendor = await requireVendor();
  const db = await getDb();
  const rows = await db.query(
    `SELECT r.id, r.rating, r.title, r.body, r.vendor_reply, r.vendor_reply_at, r.created_at, r.status,
            p.name AS product_name, p.id AS product_id, p.slug AS product_slug, cu.first_name AS customer_first_name
     FROM reviews r JOIN products p ON p.id = r.product_id JOIN customers cu ON cu.id = r.customer_id
     WHERE p.vendor_id = $1 AND r.status = 'published' ORDER BY r.created_at DESC LIMIT 100`,
    [vendor.id],
  );
  const avg = rows.rows.length ? rows.rows.reduce((s, r) => s + Number(r.rating), 0) / rows.rows.length : 0;
  return jsonOk({
    reviews: rows.rows.map((r) => ({
      id: r.id,
      rating: Number(r.rating),
      title: r.title,
      body: r.body,
      vendorReply: r.vendor_reply,
      vendorReplyAt: r.vendor_reply_at ? new Date(r.vendor_reply_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      productId: r.product_id,
      productName: r.product_name,
      productSlug: r.product_slug,
      customerName: `${r.customer_first_name || "Customer"} ${""}`.trim(),
    })),
    average: Math.round(avg * 10) / 10,
  });
}, { csrf: false });

/** POST /api/vendor/reviews { reviewId, reply } — public reply from the vendor. */
export const POST = route(async (req) => {
  const vendor = await requireVendor();
  const body = await readJson(req);
  const reply = str(body.reply, 1000);
  if (reply.length < 2) throw new ApiError(400, "Please write a reply.");
  const db = await getDb();
  const r = await db.query(
    `UPDATE reviews r SET vendor_reply = $3, vendor_reply_at = now(), updated_at = now()
     FROM products p WHERE r.product_id = p.id AND r.id = $1 AND p.vendor_id = $2 AND r.status = 'published' RETURNING r.id`,
    [String(body.reviewId || ""), vendor.id, reply],
  );
  if (!r.rows[0]) throw new ApiError(404, "Review not found for your store.");
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "review.replied", entityType: "review", entityId: String(body.reviewId) });
  return jsonOk({ message: "Reply published." });
});
