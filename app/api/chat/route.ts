import { cookies } from "next/headers";
import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { randomToken } from "@/lib/server/crypto";
import { CHAT_COOKIE, createConversation, generateAssistantMessage, getActiveConversation, getMessages, isAiAvailable as aiUp, postCustomerMessage } from "@/lib/server/support";

export const dynamic = "force-dynamic";

async function readGuestToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(CHAT_COOKIE)?.value || null;
}

/** GET /api/chat — current conversation for the signed-in customer or guest cookie. */
export const GET = route(async () => {
  const customer = await getCurrentCustomer();
  const guestToken = await readGuestToken();
  const db = await getDb();
  if (!customer && !guestToken) return jsonOk({ conversation: null, messages: [], aiConfigured: aiUp() });
  const conv = await getActiveConversation(db, { customerId: customer?.id ?? null, guestToken: customer ? null : guestToken });
  if (!conv) return jsonOk({ conversation: null, messages: [], aiConfigured: aiUp() });
  return jsonOk({
    conversation: { id: conv.id, mode: conv.mode, status: conv.status, subject: conv.subject },
    messages: await getMessages(db, conv.id),
    aiConfigured: aiUp(),
  });
}, { csrf: false });

/** POST /api/chat { message, name?, email? } — send a message; AI replies unless a human has taken over. */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const message = String(body.message || "").trim();
  if (!message) throw new ApiError(400, "Please type a message.");
  if (message.length > 2000) throw new ApiError(400, "Please keep messages under 2000 characters.");
  const customer = await getCurrentCustomer();
  if (customer && customer.status !== "active") throw new ApiError(403, "Your account has been suspended. Please contact support.");

  let guestToken = await readGuestToken();
  if (!customer && !guestToken) {
    guestToken = randomToken(24);
    const jar = await cookies();
    jar.set(CHAT_COOKIE, guestToken, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30, secure: (process.env.APP_URL || "").startsWith("https://") });
  }
  const db = await getDb();
  const actor = { customerId: customer?.id ?? null, guestToken: customer ? null : guestToken };
  let conv = await getActiveConversation(db, actor);
  if (!conv) {
    conv = await createConversation(db, {
      ...actor,
      guestName: String(body.name || "").trim().slice(0, 80) || null,
      guestEmail: String(body.email || "").trim().toLowerCase().slice(0, 200) || null,
    });
  }

  // Light rate limiting: max 30 customer messages per conversation per 10 minutes.
  const recent = await db.query<{ c: number }>(
    "SELECT count(*)::int AS c FROM chat_messages WHERE conversation_id = $1 AND sender_type = 'customer' AND created_at > now() - interval '10 minutes'",
    [conv.id],
  );
  if (Number(recent.rows[0]?.c ?? 0) >= 30) throw new ApiError(429, "You're sending messages very quickly. Please wait a moment before trying again.");

  const posted = await postCustomerMessage(db, conv, message, { transcriptEmail: customer ? null : String(body.email || "").trim().toLowerCase() || null });

  if (posted.conversation.mode === "human") {
    return jsonOk({
      conversation: { id: posted.conversation.id, mode: posted.conversation.mode, status: posted.conversation.status },
      newMessages: [posted.customerMessage],
      awaitingAgent: true,
      aiConfigured: aiUp(),
    });
  }

  const aiResult = await generateAssistantMessage(db, conv.id, message);
  const newMessages = [posted.customerMessage];
  if (aiResult.message) newMessages.push(aiResult.message);
  const fresh = (await db.query("SELECT id, sender_type, body, meta, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY created_at ASC, id ASC", [conv.id])).rows;
  const last = fresh[fresh.length - 1];
  if (last && last.sender_type === "system" && !newMessages.some((m) => m.id === last.id)) {
    newMessages.push({ id: last.id, senderType: "system", body: last.body, meta: last.meta ?? null, createdAt: new Date(last.created_at).toISOString() });
  }
  return jsonOk({
    conversation: { id: aiResult.conversation.id, mode: aiResult.conversation.mode, status: aiResult.conversation.status },
    newMessages,
    awaitingAgent: aiResult.conversation.mode === "human",
    aiConfigured: aiResult.usedAi,
    fallbackReason: aiResult.fallbackReason,
    handover: aiResult.handover,
  });
});
