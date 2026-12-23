import "server-only";
import type { Queryable } from "./db";
import { newId, randomToken, sha256hex } from "./crypto";

export type TokenAudience = "customer" | "vendor";
export type TokenType = "verify_email" | "password_reset";

export async function issueAuthToken(q: Queryable, audience: TokenAudience, actorId: string, type: TokenType, ttlMinutes: number): Promise<string> {
  const token = randomToken(32);
  // Invalidate earlier unused tokens of the same type for this actor.
  await q.query("UPDATE auth_tokens SET used_at = now() WHERE audience = $1 AND actor_id = $2 AND type = $3 AND used_at IS NULL", [audience, actorId, type]);
  await q.query(
    "INSERT INTO auth_tokens (id, audience, actor_id, type, token_hash, expires_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [newId("tok"), audience, actorId, type, sha256hex(token), new Date(Date.now() + ttlMinutes * 60_000)],
  );
  return token;
}

/** Atomically consume a token. Returns the actor id when valid, unused and unexpired. */
export async function consumeAuthToken(q: Queryable, audience: TokenAudience, type: TokenType, token: string): Promise<string | null> {
  if (!token || typeof token !== "string" || token.length < 20) return null;
  const res = await q.query<{ actor_id: string }>(
    `UPDATE auth_tokens SET used_at = now()
     WHERE token_hash = $1 AND audience = $2 AND type = $3 AND used_at IS NULL AND expires_at > now()
     RETURNING actor_id`,
    [sha256hex(token), audience, type],
  );
  return res.rows[0]?.actor_id ?? null;
}

export async function peekAuthToken(q: Queryable, audience: TokenAudience, type: TokenType, token: string): Promise<string | null> {
  if (!token || typeof token !== "string" || token.length < 20) return null;
  const res = await q.query<{ actor_id: string }>(
    "SELECT actor_id FROM auth_tokens WHERE token_hash = $1 AND audience = $2 AND type = $3 AND used_at IS NULL AND expires_at > now()",
    [sha256hex(token), audience, type],
  );
  return res.rows[0]?.actor_id ?? null;
}
