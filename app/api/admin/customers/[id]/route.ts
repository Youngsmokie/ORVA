import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit, revokeAllSessions } from "@/lib/server/auth";
import { listAddresses } from "@/lib/server/account";

export const dynamic = "force-dynamic";

/** GET /api/admin/customers/[id] */
export const GET = route(async (_req, ctx) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const c = (await db.query("SELECT id, first_name, last_name, email, phone, status, is_guest, email_verified_at, created_at, last_login_at FROM customers WHERE id = $1", [String(id)])).rows[0];
  if (!c) throw new ApiError(404, "Customer not found.");
  const [orders, addresses, reviews, convs] = await Promise.all([
    db.query("SELECT id, order_number, status, payment_status, total_minor, amount_paid_minor, amount_refunded_minor, placed_at, paid_at FROM orders WHERE customer_id = $1 ORDER BY placed_at DESC LIMIT 50", [String(id)]),
    listAddresses(db, String(id)),
    db.query("SELECT r.id, r.rating, r.title, r.body, r.status, r.created_at, p.name AS product_name, p.id AS product_id FROM reviews r JOIN products p ON p.id = r.product_id WHERE r.customer_id = $1 ORDER BY r.created_at DESC LIMIT 50", [String(id)]),
    db.query("SELECT id, subject, status, mode, last_message_at, created_at FROM support_conversations WHERE customer_id = $1 ORDER BY last_message_at DESC LIMIT 20", [String(id)]),
  ]);
  const paid = orders.rows.filter((o) => Number(o.amount_paid_minor) > 0);
  return jsonOk({
    customer: {
      id: c.id,
      firstName: c.first_name,
      lastName: c.last_name,
      name: `${c.first_name} ${c.last_name}`.trim(),
      email: c.email,
      phone: c.phone,
      status: c.status,
      isGuest: Boolean(c.is_guest),
      emailVerified: Boolean(c.email_verified_at),
      createdAt: new Date(c.created_at).toISOString(),
      lastLoginAt: c.last_login_at ? new Date(c.last_login_at).toISOString() : null,
      paidOrders: paid.length,
      lifetimeMinor: paid.reduce((s, o) => s + Number(o.amount_paid_minor) - Number(o.amount_refunded_minor), 0),
    },
    orders: orders.rows.map((o) => ({ id: o.id, orderNumber: o.order_number, status: o.status, paymentStatus: o.payment_status, totalMinor: Number(o.total_minor), amountPaidMinor: Number(o.amount_paid_minor), amountRefundedMinor: Number(o.amount_refunded_minor), placedAt: new Date(o.placed_at).toISOString(), paidAt: o.paid_at ? new Date(o.paid_at).toISOString() : null })),
    addresses,
    reviews: reviews.rows.map((r) => ({ id: r.id, rating: Number(r.rating), title: r.title, body: r.body, status: r.status, createdAt: new Date(r.created_at).toISOString(), productName: r.product_name, productId: r.product_id })),
    conversations: convs.rows.map((x) => ({ id: x.id, subject: x.subject, status: x.status, mode: x.mode, lastMessageAt: new Date(x.last_message_at).toISOString(), createdAt: new Date(x.created_at).toISOString() })),
  });
}, { csrf: false });

/** PATCH /api/admin/customers/[id] { action: "status", status: "active"|"suspended" } */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const c = (await db.query("SELECT id, email, status FROM customers WHERE id = $1", [String(id)])).rows[0];
  if (!c) throw new ApiError(404, "Customer not found.");
  const body = await readJson(req);
  if (body.action !== "status") throw new ApiError(400, "Unknown customer action.");
  const status = body.status === "suspended" ? "suspended" : "active";
  if (status === c.status) return jsonOk({ status, message: `Customer is already ${status}.` });
  await db.query("UPDATE customers SET status = $2, updated_at = now() WHERE id = $1", [String(id), status]);
  if (status === "suspended") await revokeAllSessions(db, "customer", String(id));
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: status === "suspended" ? "customer.suspended" : "customer.reactivated", entityType: "customer", entityId: String(id), metadata: { email: c.email } });
  return jsonOk({ status, message: status === "suspended" ? "Customer suspended and signed out of all sessions." : "Customer reactivated." });
});
