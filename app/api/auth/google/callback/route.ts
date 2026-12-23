import { NextResponse } from "next/server";
import { getDb } from "@/lib/server/db";
import { hashPassword, newId, randomToken } from "@/lib/server/crypto";
import { startSession, audit, rateLimit } from "@/lib/server/auth";
import { getClientIp } from "@/lib/server/http";
import { mergeGuestCart } from "@/lib/server/cart";
import { exchangeSupabaseCode, googleAuthConfigured } from "@/lib/server/supabase-auth";

export const dynamic = "force-dynamic";

function fail(origin: string, message: string) {
  const res = NextResponse.redirect(`${origin}/login?oauth_error=${encodeURIComponent(message.slice(0, 300))}`);
  res.cookies.set("orva_oauth_state", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

function parseCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

/** GET /api/auth/google/callback — completes the Supabase Google OAuth (PKCE) flow. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = (process.env.APP_URL || url.origin).replace(/\/+$/, "");
  const providerError = url.searchParams.get("error");
  if (providerError) {
    const desc = url.searchParams.get("error_description") || providerError;
    return fail(origin, `Google sign-in was cancelled or refused: ${desc}`);
  }
  if (!googleAuthConfigured()) return fail(origin, "Google sign-in is not configured on this server.");

  const code = url.searchParams.get("code") || "";
  const state = url.searchParams.get("state") || "";
  const raw = parseCookie(req, "orva_oauth_state");
  if (!code) return fail(origin, "Google sign-in did not return an authorization code. Please try again.");
  if (!raw || !state) return fail(origin, "The Google sign-in session expired. Please try again.");

  const dot = raw.indexOf(".");
  if (dot <= 0) return fail(origin, "Invalid Google sign-in state. Please try again.");
  const cookieState = raw.slice(0, dot);
  const encoded = raw.slice(dot + 1);
  if (cookieState !== state) return fail(origin, "Google sign-in state did not match. Please try again.");

  let stored: { next?: string; verifier?: string; ts?: number };
  try {
    stored = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return fail(origin, "Invalid Google sign-in session. Please try again.");
  }
  if (!stored.verifier || !stored.ts || Date.now() - Number(stored.ts) > 10 * 60 * 1000) {
    return fail(origin, "The Google sign-in session expired. Please try again.");
  }
  const nextRaw = String(stored.next || "/account");
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw.slice(0, 200) : "/account";

  let identity;
  try {
    identity = await exchangeSupabaseCode({ code, codeVerifier: stored.verifier });
  } catch (err) {
    return fail(origin, err instanceof Error ? err.message : "Google sign-in could not be completed.");
  }

  try {
    const db = await getDb();
    const ip = getClientIp(req);
    await rateLimit(db, { scope: "customer_oauth", identifier: `${identity.sub}|${ip}`, max: 12, windowSec: 600 });

    const bySub = await db.query("SELECT * FROM customers WHERE google_sub = $1", [identity.sub]);
    let customer = bySub.rows[0];
    if (!customer) {
      const byEmail = await db.query("SELECT * FROM customers WHERE lower(email) = $1", [identity.email]);
      customer = byEmail.rows[0];
    }

    if (customer && customer.status === "suspended") {
      return fail(origin, "This ORVA account has been suspended. Contact support if you believe this is a mistake.");
    }

    if (!customer) {
      const id = newId("cus");
      // Google accounts have no ORVA password; store an unguessable random hash so password login is never possible for it.
      const passwordHash = await hashPassword(`google-oauth:${randomToken(32)}`);
      await db.query(
        `INSERT INTO customers (id, first_name, last_name, email, phone, password_hash, email_verified_at, status, is_guest, google_sub, avatar_url, last_login_at)
         VALUES ($1,$2,$3,$4,NULL,$5,now(),'active',FALSE,$6,$7,now())`,
        [id, identity.firstName, identity.lastName, identity.email, passwordHash, identity.sub, identity.avatarUrl],
      );
      customer = { id, email: identity.email, first_name: identity.firstName, last_name: identity.lastName, is_guest: false };
      await audit(db, { actorType: "customer", actorId: id, actorEmail: identity.email, action: "customer.oauth_registered", entityType: "customer", entityId: id, ip, metadata: { provider: "google" } });
    } else {
      const wasGuest = Boolean(customer.is_guest);
      const needsProfile = wasGuest || !customer.first_name || customer.first_name === "Guest";
      const guestClaimHash = wasGuest ? await hashPassword(`google-oauth:${randomToken(32)}`) : null;
      await db.query(
        `UPDATE customers SET google_sub = COALESCE(google_sub, $1), email_verified_at = COALESCE(email_verified_at, now()),
           avatar_url = COALESCE($2, avatar_url),
           first_name = CASE WHEN $3 THEN $4 ELSE first_name END,
           last_name = CASE WHEN $3 THEN $5 ELSE last_name END,
           password_hash = COALESCE($6, password_hash),
           is_guest = FALSE, last_login_at = now(), updated_at = now()
         WHERE id = $7`,
        [identity.sub, identity.avatarUrl, needsProfile, identity.firstName, identity.lastName, guestClaimHash, customer.id],
      );
      await audit(db, { actorType: "customer", actorId: customer.id, actorEmail: customer.email, action: wasGuest ? "customer.guest_claimed_google" : "customer.oauth_login", entityType: "customer", entityId: customer.id, ip, metadata: { provider: "google" } });
    }

    // If an ORVA password account with the same (Google-verified) email exists, link Google to it.
    if (customer && !customer.google_sub) {
      await db.query("UPDATE customers SET google_sub = $1, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $2 AND google_sub IS NULL", [identity.sub, customer.id]);
    }

    await startSession(db, "customer", customer.id, req);
    await mergeGuestCart(db, customer.id).catch(() => undefined);
    await audit(db, { actorType: "customer", actorId: customer.id, actorEmail: customer.email, action: "customer.login", entityType: "customer", entityId: customer.id, ip, metadata: { provider: "google" } });

    const res = NextResponse.redirect(`${origin}${next}`);
    res.cookies.set("orva_oauth_state", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    console.error("[orva:oauth:google]", err instanceof Error ? err.message : err);
    return fail(origin, "Google sign-in could not be completed on the server. Please try again.");
  }
}
