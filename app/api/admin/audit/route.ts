import { getDb } from "@/lib/server/db";
import { jsonOk, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

/** GET /api/admin/audit?actorType=&action=&q=&page= — append-only staff/actor audit trail. */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin"]);
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["1=1"];
  const params: any[] = [];
  if (sp.get("actorType") && ["admin", "vendor", "customer", "system"].includes(sp.get("actorType")!)) {
    params.push(sp.get("actorType")); where.push(`actor_type = $${params.length}`);
  }
  if (sp.get("action")?.trim()) {
    params.push(`${sp.get("action")!.trim().slice(0, 60).replace(/[%_]/g, "")}%`); where.push(`action LIKE $${params.length}`);
  }
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(actor_email ILIKE $${params.length} OR action ILIKE $${params.length} OR entity_id ILIKE $${params.length} OR metadata::text ILIKE $${params.length})`);
  }
  const page = Math.max(1, Math.min(200, Number(sp.get("page") || 1) || 1));
  const perPage = 50;
  const total = await db.query<{ c: number }>(`SELECT count(*)::int AS c FROM audit_logs WHERE ${where.join(" AND ")}`, params);
  const rows = await db.query(
    `SELECT id, actor_type, actor_id, actor_email, action, entity_type, entity_id, metadata, ip, created_at
     FROM audit_logs WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`,
    params,
  );
  const actions = await db.query("SELECT DISTINCT split_part(action, '.', 1) AS ns FROM audit_logs ORDER BY 1");
  return jsonOk({
    entries: rows.rows.map((a) => ({ id: a.id, actorType: a.actor_type, actorId: a.actor_id, actorEmail: a.actor_email, action: a.action, entityType: a.entity_type, entityId: a.entity_id, metadata: a.metadata, ip: a.ip, createdAt: new Date(a.created_at).toISOString() })),
    total: Number(total.rows[0]?.c ?? 0),
    page,
    perPage,
    namespaces: actions.rows.map((a) => a.ns),
  });
}, { csrf: false });
