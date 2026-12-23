import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { hashPassword } from "@/lib/server/crypto";
import { consumeAuthToken, peekAuthToken } from "@/lib/server/tokens";
import { revokeAllSessions, audit } from "@/lib/server/auth";
import { passwordProblem } from "@/lib/shared";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const token = String(body.token || "");
  const password = String(body.password || "");
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(400, problem);
  const db = await getDb();
  const actorId = await peekAuthToken(db, "customer", "password_reset", token);
  if (!actorId) throw new ApiError(400, "This reset link is invalid or has expired. Please request a new one.");
  const consumed = await consumeAuthToken(db, "customer", "password_reset", token);
  if (!consumed) throw new ApiError(400, "This reset link is invalid or has expired. Please request a new one.");
  const hash = await hashPassword(password);
  await db.query("UPDATE customers SET password_hash = $2, is_guest = FALSE, updated_at = now() WHERE id = $1", [consumed, hash]);
  await revokeAllSessions(db, "customer", consumed);
  await audit(db, { actorType: "customer", actorId: consumed, action: "customer.password_reset", entityType: "customer", entityId: consumed });
  return jsonOk({ message: "Your password has been updated. You can now sign in." });
});
