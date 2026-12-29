import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { randomToken } from "@/lib/server/crypto";
import { getOrigin } from "@/lib/server/http";
import { buildGoogleAuthorizeUrl, googleAuthConfigured } from "@/lib/server/supabase-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = getOrigin(req);
  const nextRaw = url.searchParams.get("next") || "/account";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw.slice(0, 200) : "/account";

  if (!googleAuthConfigured()) {
    return NextResponse.redirect(`${origin}/login?oauth_error=${encodeURIComponent("Google sign-in is not configured.")}`);
  }

  const verifier = randomToken(48);
  const codeChallenge = crypto.createHash("sha256").update(verifier).digest("base64url");

  // Encode verifier, next, and timestamp into the OAuth state parameter as
  // base64url JSON. Supabase forwards this state parameter through the
  // Google consent screen redirect chain.
  const statePayload = { v: verifier, n: next, t: Date.now() };
  const state = Buffer.from(JSON.stringify(statePayload)).toString("base64url");

  // Also include verifier and next in the redirect_to URL as fallback.
  const callbackUrl = new URL(`${origin}/api/auth/google/callback`);
  callbackUrl.searchParams.set("v", verifier);
  callbackUrl.searchParams.set("n", next);
  const redirectWithVerifier = callbackUrl.toString();

  try {
    const authorizeUrl = await buildGoogleAuthorizeUrl({ redirectTo: redirectWithVerifier, state, codeChallenge });
    return NextResponse.redirect(authorizeUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not start Google sign-in.";
    return NextResponse.redirect(`${origin}/login?oauth_error=${encodeURIComponent(msg)}`);
  }
}
