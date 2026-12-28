import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { getMessages, postAgentMessage } from "@/lib/server/support";
import { broadcast } from "@/lib/server/notify";

export const dynamic = "force-dynamic";

/** GET /api/admin/support?c=&status=&mode=&q= — support inbox (conversations + optional thread). */
export const GET = route(async (req) => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const sp = new URL(req.url).searchParams;
  const where = ["1=1"];
  const params: any[] = [];
  if (sp.get("status") && ["open", "pending", "resolved"].includes(sp.get("status")!)) {
    params.push(sp.get("status")); where.push(`c.status = $${params.length}`);
  }
  if (sp.get("mode") && ["ai", "human"].includes(sp.get("mode")!)) {
    params.push(sp.get("mode")); where.push(`c.mode = $${params.length}`);
  }
  if (sp.get("q")?.trim()) {
    params.push(`%${sp.get("q")!.trim().slice(0, 80).replace(/[%_]/g, "")}%`);
    where.push(`(c.subject ILIKE $${params.length} OR c.guest_name ILIKE $${params.length} OR c.guest_email ILIKE $${params.length} OR cu.first_name ILIKE $${params.length} OR cu.last_name ILIKE $${params.length} OR cu.email ILIKE $${params.length})`);
  }
  const rows = await db.query(
    `SELECT c.*, cu.first_name, cu.last_name, cu.email AS customer_email, a.name AS assigned_name,
            (SELECT count(*)::int FROM chat_messages m WHERE m.conversation_id = c.id) AS message_count,
            (SELECT m.body FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
            (SELECT m.sender_type FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_sender,
            (SELECT count(*)::int FROM chat_messages m WHERE m.conversation_id = c.id AND m.sender_type = 'customer' AND m.created_at > now() - interval '24 hours') AS customer_msgs_24h
     FROM support_conversations c LEFT JOIN customers cu ON cu.id = c.customer_id LEFT JOIN admins a ON a.id = c.assigned_admin_id
     WHERE ${where.join(" AND ")} ORDER BY (c.status = 'resolved') ASC, c.last_message_at DESC LIMIT 150`,
    params,
  );
  const counts = await db.query(
    `SELECT count(*) FILTER (WHERE status <> 'resolved')::int AS open, count(*) FILTER (WHERE status <> 'resolved' AND mode = 'human')::int AS awaiting_human,
            count(*) FILTER (WHERE status = 'resolved')::int AS resolved, count(*)::int AS total FROM support_conversations`,
  );
  const conversations = rows.rows.map((c) => ({
    id: c.id,
    subject: c.subject,
    status: c.status,
    mode: c.mode,
    customerId: c.customer_id,
    customerName: c.customer_id ? `${c.first_name || ""} ${c.last_name || ""}`.trim() : c.guest_name || "Guest shopper",
    customerEmail: c.customer_id ? c.customer_email : c.guest_email,
    isGuest: !c.customer_id,
    assignedName: c.assigned_name,
    messageCount: Number(c.message_count || 0),
    lastMessage: c.last_message,
    lastSender: c.last_sender,
    lastMessageAt: new Date(c.last_message_at).toISOString(),
    createdAt: new Date(c.created_at).toISOString(),
  }));
  let thread: any = null;
  if (sp.get("c")) {
    const conv = conversations.find((c) => c.id === sp.get("c"));
    if (conv) {
      let recentOrders: any[] = [];
      if (conv.customerId) {
        const o = await db.query("SELECT id, order_number, status, payment_status, total_minor, placed_at FROM orders WHERE customer_id = $1 ORDER BY placed_at DESC LIMIT 5", [conv.customerId]);
        recentOrders = o.rows.map((x) => ({ id: x.id, orderNumber: x.order_number, status: x.status, paymentStatus: x.payment_status, totalMinor: Number(x.total_minor), placedAt: new Date(x.placed_at).toISOString() }));
      }
      thread = { ...conv, messages: await getMessages(db, conv.id), recentOrders };
    }
  }
  return jsonOk({
    conversations,
    thread,
    counts: { open: Number(counts.rows[0]?.open || 0), awaitingHuman: Number(counts.rows[0]?.awaiting_human || 0), resolved: Number(counts.rows[0]?.resolved || 0), total: Number(counts.rows[0]?.total || 0) },
  });
}, { csrf: false });

/** PATCH /api/admin/support { id, action: "send"|"resolve"|"reopen"|"assign_me", body? } */
export const PATCH = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin", "support"]);
  const body = await readJson(req);
  const id = String(body.id || "");
  if (!id) throw new ApiError(400, "Conversation id is required.");
  const db = await getDb();
  const conv = (await db.query("SELECT * FROM support_conversations WHERE id = $1", [id])).rows[0];
  if (!conv) throw new ApiError(404, "Conversation not found.");
  const action = String(body.action || "");

  if (action === "send") {
    if (conv.status === "resolved") throw new ApiError(409, "Reopen the conversation before replying.");
    const res = await postAgentMessage(db, id, { id: admin.id, name: admin.name }, String(body.body || ""));
    await db.query("UPDATE support_conversations SET assigned_admin_id = COALESCE(assigned_admin_id, $2) WHERE id = $1", [id, admin.id]);
    return jsonOk({ message: res.message, conversation: { id: res.conversation.id, status: res.conversation.status, mode: res.conversation.mode } });
  }
  if (action === "resolve") {
    await db.query("UPDATE support_conversations SET status = 'resolved', mode = 'human', updated_at = now() WHERE id = $1", [id]);
    if (!conv.customer_id && conv.guest_token) {
      // nothing else needed; conversation is visible to the guest until they start a new chat
    }
    await broadcast("support", { conversationId: id, resolved: true });
    return jsonOk({ message: "Conversation marked as resolved." });
  }
  if (action === "reopen") {
    await db.query("UPDATE support_conversations SET status = 'open', mode = 'human', assigned_admin_id = COALESCE(assigned_admin_id, $2), updated_at = now() WHERE id = $1", [id, admin.id]);
    await broadcast("support", { conversationId: id, reopened: true });
    return jsonOk({ message: "Conversation reopened." });
  }
  if (action === "assign_me") {
    await db.query("UPDATE support_conversations SET assigned_admin_id = $2, mode = 'human', status = CASE WHEN status = 'resolved' THEN status ELSE 'open' END, updated_at = now() WHERE id = $1", [id, admin.id]);
    return jsonOk({ message: "Conversation assigned to you." });
  }
  if (action === "delete") {
    await db.query("DELETE FROM chat_messages WHERE conversation_id = $1", [id]);
    await db.query("DELETE FROM support_conversations WHERE id = $1", [id]);
    await broadcast("support", { conversationId: id, deleted: true });
    return jsonOk({ message: "Conversation deleted." });
  }
  throw new ApiError(400, "Unknown support action.");
});
