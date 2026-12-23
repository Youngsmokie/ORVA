import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, route } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getActiveConversation, getMessages, handoverConversation } from "@/lib/server/support";
import { guestChatToken } from "@/lib/server/chat-helpers";

/** POST /api/chat/handover — customer asks for a human agent. */
export const POST = route(async () => {
  const customer = await getCurrentCustomer();
  const guestToken = customer ? null : await guestChatToken();
  const db = await getDb();
  const conv = await getActiveConversation(db, { customerId: customer?.id ?? null, guestToken });
  if (!conv) throw new ApiError(404, "Start a conversation first.");
  const updated = await handoverConversation(db, conv, "Customer requested a human agent from the chat window.");
  return jsonOk({
    conversation: { id: updated.id, mode: updated.mode, status: updated.status },
    messages: await getMessages(db, updated.id),
    awaitingAgent: true,
  });
});
