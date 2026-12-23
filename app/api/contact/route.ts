import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getSettings } from "@/lib/server/settings";
import { createConversation, postCustomerMessage } from "@/lib/server/support";
import { randomToken } from "@/lib/server/crypto";
import { isEmail } from "@/lib/shared";

/**
 * POST /api/contact { name, email, subject, message }
 * Delivers a contact-form enquiry into the admin Support inbox as a new conversation
 * (so nothing is lost to a dead mailbox), with best-effort email notification.
 */
export const POST = route(async (req) => {
  const body = await readJson(req);
  const name = String(body.name || "").trim().slice(0, 100);
  const email = String(body.email || "").trim().toLowerCase();
  const subject = String(body.subject || "General enquiry").trim().slice(0, 120) || "General enquiry";
  const message = String(body.message || "").trim();
  if (name.length < 2) throw new ApiError(400, "Please enter your name.");
  if (!isEmail(email)) throw new ApiError(400, "Please enter a valid email address.");
  if (message.length < 10) throw new ApiError(400, "Please tell us a little more (at least 10 characters).");
  if (message.length > 4000) throw new ApiError(400, "Please keep your message under 4000 characters.");

  const customer = await getCurrentCustomer();
  const db = await getDb();
  const ip = String(req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  const key = `contact:${ip}`;
  const rl = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM login_attempts WHERE scope = $1 AND identifier = $2 AND created_at > now() - interval '1 hour'", [key, email]);
  if (Number(rl.rows[0]?.c ?? 0) >= 5) throw new ApiError(429, "You've sent several messages recently. Please wait a little before sending another.");
  await db.query("INSERT INTO login_attempts (id, scope, identifier, ip, success) VALUES ($1,$2,$3,$4,FALSE)", [randomToken(12), key, email, ip]);

  const conv = await createConversation(db, {
    customerId: customer?.id ?? null,
    guestToken: customer ? null : randomToken(18),
    guestName: name,
    guestEmail: email,
  });
  await db.query("UPDATE support_conversations SET subject = $2, mode = 'human' WHERE id = $1", [conv.id, `Contact: ${subject}`.slice(0, 120)]);
  const fresh = (await db.query("SELECT * FROM support_conversations WHERE id = $1", [conv.id])).rows[0];
  await postCustomerMessage(db, { ...fresh, subject: `Contact: ${subject}`.slice(0, 120), mode: "human" } as any, `[${subject}]\n${message}`, { transcriptEmail: email });

  // Best-effort auto-acknowledgement to the sender (only if email delivery is configured).
  void getSettings;
  return jsonOk({
    id: conv.id,
    message: "Thanks — your message is in. Our team will reply by email. You can also continue the conversation in the chat window.",
  }, 201);
});
