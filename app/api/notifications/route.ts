import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { getCurrentCustomer, getCurrentVendor, getCurrentAdmin } from "@/lib/server/auth";
import { broadcast } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

type Who = { audience: "customer" | "vendor" | "admin"; id: string };
async function resolveWho(req: Request): Promise<Who> {
  const url = new URL(req.url);
  const hint = url.searchParams.get("audience");
  if (hint !== "vendor" && hint !== "admin") {
    const c = await getCurrentCustomer();
    if (c) return { audience: "customer", id: c.id };
  }
  if (hint !== "admin") {
    const v = await getCurrentVendor();
    if (v) return { audience: "vendor", id: v.id };
  }
  const a = await getCurrentAdmin();
  if (a) return { audience: "admin", id: a.id };
  throw new ApiError(401, "Sign in to view notifications.");
}

/** GET /api/notifications?audience=customer|vendor|admin&limit=20 */
export const GET = route(async (req) => {
  const { audience, id } = await resolveWho(req);
  const limit = Math.min(Math.max(Number(new URL(req.url).searchParams.get("limit") || 15), 1), 50);
  const db = await getDb();
  const rows = await db.query(
    `SELECT id, audience, type, title, body, link, data, read_at, created_at FROM notifications
     WHERE audience = $1 AND recipient_id = $2 ORDER BY created_at DESC LIMIT ${limit}`,
    [audience, id],
  );
  const unread = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM notifications WHERE audience = $1 AND recipient_id = $2 AND read_at IS NULL", [audience, id]);
  return jsonOk({
    items: rows.rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      read: Boolean(n.read_at),
      createdAt: new Date(n.created_at).toISOString(),
    })),
    unreadCount: Number(unread.rows[0]?.c ?? 0),
  });
}, { csrf: false });

/** PATCH /api/notifications { id? , all? } — mark one or all as read. */
export const PATCH = route(async (req) => {
  const { audience, id } = await resolveWho(req);
  const body = await readJson(req).catch(() => ({}) as any);
  const db = await getDb();
  if (body.all) {
    await db.query("UPDATE notifications SET read_at = now() WHERE audience = $1 AND recipient_id = $2 AND read_at IS NULL", [audience, id]);
  } else if (body.id) {
    await db.query("UPDATE notifications SET read_at = now() WHERE id = $1 AND audience = $2 AND recipient_id = $3", [String(body.id), audience, id]);
  }
  const unread = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM notifications WHERE audience = $1 AND recipient_id = $2 AND read_at IS NULL", [audience, id]);
  void broadcast;
  return jsonOk({ unreadCount: Number(unread.rows[0]?.c ?? 0) });
});
