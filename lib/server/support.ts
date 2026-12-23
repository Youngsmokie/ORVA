import "server-only";
import type { Queryable } from "./db";
import { newId } from "./crypto";
import { ApiError } from "./http";
import { buildAssistantContext, generateAssistantReply } from "./assistant";
import { notify, notifyAdmins, deliverEmail, broadcast, simpleEmailHtml } from "./notify";
import { getSettings } from "./settings";

export type ConversationRow = {
  id: string;
  customer_id: string | null;
  guest_token: string | null;
  guest_name: string | null;
  guest_email: string | null;
  subject: string;
  status: "open" | "pending" | "resolved";
  mode: "ai" | "human";
  assigned_admin_id: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
};

export type MessageDTO = {
  id: string;
  senderType: "customer" | "ai" | "agent" | "system";
  body: string;
  meta: any;
  createdAt: string;
};

export const CHAT_COOKIE = "orva_chat";
export const MAX_MESSAGE_LEN = 2000;

export function mapMessage(m: any): MessageDTO {
  return { id: m.id, senderType: m.sender_type, body: m.body, meta: m.meta ?? null, createdAt: new Date(m.created_at).toISOString() };
}

export async function getMessages(q: Queryable, conversationId: string): Promise<MessageDTO[]> {
  const r = await q.query("SELECT id, sender_type, body, meta, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC", [conversationId]);
  return r.rows.map(mapMessage);
}

export async function getActiveConversation(q: Queryable, actor: { customerId: string | null; guestToken: string | null }): Promise<ConversationRow | null> {
  if (actor.customerId) {
    const r = await q.query<ConversationRow>(
      "SELECT * FROM support_conversations WHERE customer_id = $1 AND status <> 'resolved' ORDER BY last_message_at DESC LIMIT 1",
      [actor.customerId],
    );
    return r.rows[0] ?? null;
  }
  if (actor.guestToken) {
    const r = await q.query<ConversationRow>(
      "SELECT * FROM support_conversations WHERE guest_token = $1 AND status <> 'resolved' ORDER BY last_message_at DESC LIMIT 1",
      [actor.guestToken],
    );
    return r.rows[0] ?? null;
  }
  return null;
}

export async function createConversation(q: Queryable, actor: { customerId: string | null; guestToken: string | null; guestName?: string | null; guestEmail?: string | null }): Promise<ConversationRow> {
  let guestName = actor.guestName ?? null;
  let guestEmail = actor.guestEmail ?? null;
  if (actor.customerId) {
    const c = (await q.query("SELECT first_name, last_name, email FROM customers WHERE id = $1", [actor.customerId])).rows[0];
    if (c) {
      guestName = guestName || `${c.first_name} ${c.last_name}`.trim();
      guestEmail = guestEmail || c.email;
    }
  }
  const id = newId("cnv");
  await q.query(
    "INSERT INTO support_conversations (id, customer_id, guest_token, guest_name, guest_email, subject, status, mode) VALUES ($1,$2,$3,$4,$5,$6,'open','ai')",
    [id, actor.customerId, actor.customerId ? null : actor.guestToken, guestName, guestEmail, "Support chat"],
  );
  const row = (await q.query<ConversationRow>("SELECT * FROM support_conversations WHERE id = $1", [id])).rows[0];
  return row;
}

function titleFromMessage(message: string): string {
  const clean = message.replace(/\s+/g, " ").trim();
  return clean.length > 64 ? clean.slice(0, 61) + "…" : clean || "Support chat";
}

async function lastCustomerIdentity(q: Queryable, conv: ConversationRow): Promise<{ name: string; email: string | null; customerId: string | null }> {
  let name = conv.guest_name || "Guest shopper";
  let email = conv.guest_email || null;
  if (conv.customer_id) {
    const c = (await q.query("SELECT first_name, last_name, email FROM customers WHERE id = $1", [conv.customer_id])).rows[0];
    if (c) {
      name = `${c.first_name} ${c.last_name}`.trim();
      email = c.email;
    }
  }
  return { name, email, customerId: conv.customer_id };
}

export async function postCustomerMessage(
  db: Queryable,
  conv: ConversationRow,
  rawMessage: string,
  opts: { transcriptEmail?: string | null } = {},
): Promise<{ customerMessage: MessageDTO; conversation: ConversationRow; awaitingAgent: boolean }> {
  const message = String(rawMessage || "").trim();
  if (!message) throw new ApiError(400, "Please type a message.");
  if (message.length > MAX_MESSAGE_LEN) throw new ApiError(400, `Please keep messages under ${MAX_MESSAGE_LEN} characters.`);

  const fresh = (await db.query<ConversationRow>("SELECT * FROM support_conversations WHERE id = $1", [conv.id])).rows[0];
  if (!fresh) throw new ApiError(404, "Conversation not found.");
  if (fresh.status === "resolved") throw new ApiError(409, "This conversation is closed. Please start a new chat.");

  const msgId = newId("msg");
  await db.query("INSERT INTO chat_messages (id, conversation_id, sender_type, body) VALUES ($1,$2,'customer',$3)", [msgId, fresh.id, message]);
  const firstCustomerMsg = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM chat_messages WHERE conversation_id = $1 AND sender_type = 'customer'", [fresh.id]);
  const patchSubject = Number(firstCustomerMsg.rows[0]?.c ?? 0) === 1 && fresh.subject === "Support chat";
  const transcriptEmail = opts.transcriptEmail || fresh.guest_email || null;
  const updated = (
    await db.query<ConversationRow>(
      `UPDATE support_conversations SET last_message_at = now(), updated_at = now(), status = CASE WHEN status = 'resolved' THEN status ELSE 'open' END,
         subject = CASE WHEN $2 THEN $3 ELSE subject END,
         guest_email = COALESCE(guest_email, $4)
       WHERE id = $1 RETURNING *`,
      [fresh.id, patchSubject, patchSubject ? titleFromMessage(message) : fresh.subject, transcriptEmail],
    )
  ).rows[0];

  const identity = await lastCustomerIdentity(db, updated);
  const preview = message.length > 140 ? message.slice(0, 137) + "…" : message;
  const { notifications, site } = await getSettings(db);
  if (notifications.supportMessages) {
    await notifyAdmins(db, {
      type: "support_message",
      title: `New support message from ${identity.name}`,
      body: preview,
      link: `/admin/support?c=${updated.id}`,
      roles: ["super_admin", "admin", "support"],
      data: { conversationId: updated.id },
    });
    if (notifications.emailEnabled && site.supportEmail) {
      await deliverEmail(db, {
        to: site.supportEmail,
        subject: `New ORVA support message from ${identity.name}`,
        html: simpleEmailHtml("New support message", `<p><strong>${identity.name}</strong>${identity.email ? ` (${identity.email})` : ""} wrote:</p><blockquote>${preview.replace(/[<>&]/g, "")}</blockquote>`, { label: "Open support inbox", url: `/admin/support?c=${updated.id}` }),
        text: `${identity.name}: ${preview}`,
        template: "support_message_admin",
      });
    }
  }
  await broadcast("support", { conversationId: updated.id, sender: "customer" });

  return {
    customerMessage: { id: msgId, senderType: "customer", body: message, meta: null, createdAt: new Date().toISOString() },
    conversation: updated,
    awaitingAgent: updated.mode === "human",
  };
}

export function isAiAvailable(): boolean {
  return Boolean((process.env.AI_API_KEY || "").trim());
}

/** Generate and store the AI assistant's reply for a conversation that is still in AI mode. */
export async function generateAssistantMessage(db: Queryable, conversationId: string, latestCustomerMessage: string): Promise<{ message: MessageDTO | null; conversation: ConversationRow; handover: boolean; usedAi: boolean; fallbackReason?: string }> {
  const conv = (await db.query<ConversationRow>("SELECT * FROM support_conversations WHERE id = $1", [conversationId])).rows[0];
  if (!conv) throw new ApiError(404, "Conversation not found.");
  if (conv.mode !== "ai" || conv.status === "resolved") return { message: null, conversation: conv, handover: false, usedAi: false };

  const history = (await db.query("SELECT sender_type, body FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at DESC, id DESC LIMIT 13", [conversationId])).rows
    .reverse()
    .slice(0, -1)
    .map((m) => ({ sender: m.sender_type as string, body: m.body as string }));
  const context = await buildAssistantContext(db, { customerId: conv.customer_id, message: latestCustomerMessage });
  const result = await generateAssistantReply(context, history, latestCustomerMessage);

  const msgId = newId("msg");
  let handover = result.handover;
  let finalReply = result.reply;
  let fallbackReason = result.fallbackReason;

  // When the AI provider failed and the rules fallback cannot help, be transparent and offer a human.
  if (!result.usedAi && result.fallbackReason && result.fallbackReason !== "ai_not_configured" && !handover) {
    finalReply = `${finalReply}\n\n(The AI assistant is temporarily unavailable, so this reply came from our standard help guide.)`;
  }
  if (!result.usedAi && result.fallbackReason === "ai_unavailable") {
    handover = /\b(not sure|human|agent)\b/i.test(finalReply) ? handover : handover;
  }
  const meta = {
    source: result.usedAi ? "ai" : "rules_fallback",
    fallbackReason,
    aiConfigured: isAiAvailable(),
    handoverRequested: handover,
  };
  await db.query("INSERT INTO chat_messages (id, conversation_id, sender_type, body, meta) VALUES ($1,$2,'ai',$3,$4::jsonb)", [msgId, conversationId, finalReply, JSON.stringify(meta)]);
  const updated = (
    await db.query<ConversationRow>(
      "UPDATE support_conversations SET last_message_at = now(), updated_at = now(), mode = CASE WHEN $2 THEN 'human' ELSE mode END, status = CASE WHEN $2 THEN 'open' ELSE 'pending' END WHERE id = $1 RETURNING *",
      [conversationId, handover],
    )
  ).rows[0];

  if (handover) {
    const ident = await lastCustomerIdentity(db, updated);
    await db.query("INSERT INTO chat_messages (id, conversation_id, sender_type, body, meta) VALUES ($1,$2,'system',$3,$4::jsonb)", [
      newId("msg"),
      conversationId,
      `Conversation handed over to the ORVA support team. A human agent will reply here.`,
      JSON.stringify({ handover: true }),
    ]);
    await notifyAdmins(db, {
      type: "support_handover",
      title: `Human agent requested — ${ident.name}`,
      body: latestCustomerMessage.slice(0, 140),
      link: `/admin/support?c=${conversationId}`,
      roles: ["super_admin", "admin", "support"],
      data: { conversationId },
    });
  }
  await broadcast("support", { conversationId, sender: "ai", handover });
  return { message: { id: msgId, senderType: "ai", body: finalReply, meta, createdAt: new Date().toISOString() }, conversation: updated, handover, usedAi: result.usedAi, fallbackReason };
}

/** Customer pressed "Talk to a human": switch the conversation to human mode and alert the support team. */
export async function handoverConversation(db: Queryable, conversation: ConversationRow, note?: string): Promise<ConversationRow> {
  const conv = (await db.query<ConversationRow>("SELECT * FROM support_conversations WHERE id = $1", [conversation.id])).rows[0];
  if (!conv) throw new ApiError(404, "Conversation not found.");
  if (conv.status === "resolved") throw new ApiError(409, "This conversation is closed. Please start a new chat.");
  if (conv.mode === "human") return conv;
  await db.query("INSERT INTO chat_messages (id, conversation_id, sender_type, body, meta) VALUES ($1,$2,'system',$3,$4::jsonb)", [
    newId("msg"),
    conv.id,
    "You asked to speak with a human. This conversation has been passed to the ORVA support team — an agent will reply here.",
    JSON.stringify({ handover: true }),
  ]);
  const updated = (await db.query<ConversationRow>("UPDATE support_conversations SET mode = 'human', status = 'open', last_message_at = now(), updated_at = now() WHERE id = $1 RETURNING *", [conv.id])).rows[0];
  const ident = await lastCustomerIdentity(db, updated);
  await notifyAdmins(db, {
    type: "support_handover",
    title: `Human agent requested — ${ident.name}`,
    body: note || "Customer asked to speak with a human agent in live chat.",
    link: `/admin/support?c=${conv.id}`,
    roles: ["super_admin", "admin", "support"],
    data: { conversationId: conv.id },
  });
  await broadcast("support", { conversationId: conv.id, sender: "system", handover: true });
  return updated;
}

/** Support agent replies from the admin inbox. */
export async function postAgentMessage(db: Queryable, conversationId: string, admin: { id: string; name: string }, body: string): Promise<{ message: MessageDTO; conversation: ConversationRow }> {
  const text = String(body || "").trim();
  if (!text) throw new ApiError(400, "Please type a reply.");
  if (text.length > MAX_MESSAGE_LEN) throw new ApiError(400, `Please keep replies under ${MAX_MESSAGE_LEN} characters.`);
  const conv = (await db.query<ConversationRow>("SELECT * FROM support_conversations WHERE id = $1", [conversationId])).rows[0];
  if (!conv) throw new ApiError(404, "Conversation not found.");
  if (conv.status === "resolved") throw new ApiError(409, "Reopen the conversation before replying.");
  const msgId = newId("msg");
  await db.query("INSERT INTO chat_messages (id, conversation_id, sender_type, sender_admin_id, body) VALUES ($1,$2,'agent',$3,$4)", [msgId, conversationId, admin.id, text]);
  const updated = (
    await db.query<ConversationRow>(
      `UPDATE support_conversations SET mode = 'human', status = 'open', last_message_at = now(), updated_at = now(),
         assigned_admin_id = COALESCE(assigned_admin_id, $2) WHERE id = $1 RETURNING *`,
      [conversationId, admin.id],
    )
  ).rows[0];

  // Deliver to the customer's in-app inbox (if registered) and by email when available.
  if (updated.customer_id) {
    await notify(db, {
      audience: "customer",
      recipientId: updated.customer_id,
      type: "support_reply",
      title: "ORVA Support replied to your chat",
      body: text.length > 160 ? text.slice(0, 157) + "…" : text,
      link: "/support",
      data: { conversationId },
    });
  }
  const ident = await lastCustomerIdentity(db, updated);
  if (ident.email) {
    const { notifications } = await getSettings(db);
    if (notifications.emailEnabled) {
      await deliverEmail(db, {
        to: ident.email,
        subject: "ORVA Support replied to your conversation",
        html: simpleEmailHtml("A message from ORVA Support", `<p>Hi ${ident.name.split(" ")[0] || "there"},</p><p>${admin.name} from ORVA Support replied:</p><blockquote>${text.replace(/[<>&]/g, "")}</blockquote><p>Reply in your ORVA support chat to continue the conversation.</p>`, { label: "Open support chat", url: "/support" }),
        text: `${admin.name} from ORVA Support: ${text}`,
        template: "support_reply_customer",
      });
    }
  }
  await broadcast("support", { conversationId, sender: "agent" });
  return { message: { id: msgId, senderType: "agent", body: text, meta: null, createdAt: new Date().toISOString() }, conversation: updated };
}
