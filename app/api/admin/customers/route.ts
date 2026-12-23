import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/** GET /api/admin/customers?q=&status= — customers with real order + spend aggregates. */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["1=1"];
  const params: any[] = [];
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(c.first_name ILIKE $${params.length} OR c.last_name ILIKE $${params.length} OR c.email ILIKE $${params.length} OR c.phone ILIKE $${params.length})`);
  }
  if (sp.get("status") === "active" || sp.get("status") === "suspended") {
    params.push(sp.get("status"));
    where.push(`c.status = $${params.length}`);
  }
  if (sp.get("type") === "guest") where.push("c.is_guest = TRUE");
  if (sp.get("type") === "registered") where.push("c.is_guest = FALSE");
  const rows = await db.query(
    `SELECT c.id, c.first_name, c.last_name, c.email, c.phone, c.status, c.is_guest, c.email_verified_at, c.created_at,
            (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id) AS order_count,
            (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id AND o.amount_paid_minor > 0) AS paid_order_count,
            COALESCE((SELECT SUM(o.amount_paid_minor - o.amount_refunded_minor) FROM orders o WHERE o.customer_id = c.id AND o.amount_paid_minor > 0), 0)::int AS lifetime_minor,
            (SELECT max(o.placed_at) FROM orders o WHERE o.customer_id = c.id) AS last_order_at
     FROM customers c WHERE ${where.join(" AND ")} ORDER BY c.created_at DESC LIMIT 300`,
    params,
  );
  const counts = await db.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE is_guest = FALSE)::int AS registered, count(*) FILTER (WHERE status = 'suspended')::int AS suspended FROM customers");
  return jsonOk({
    customers: rows.rows.map((c) => ({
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
      orderCount: Number(c.order_count || 0),
      paidOrderCount: Number(c.paid_order_count || 0),
      lifetimeMinor: Number(c.lifetime_minor || 0),
      lastOrderAt: c.last_order_at ? new Date(c.last_order_at).toISOString() : null,
    })),
    counts: { total: Number(counts.rows[0]?.total || 0), registered: Number(counts.rows[0]?.registered || 0), suspended: Number(counts.rows[0]?.suspended || 0) },
  });
}, { csrf: false });
