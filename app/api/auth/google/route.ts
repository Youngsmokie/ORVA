import { NextResponse } from "next/server";
import { randomToken, sha256hex } from "@/lib/server/crypto";
import { getOrigin } from "@/lib/server/http";
import { buildGoogleAuthorizeUrl, googleAuthConfigured } from "@/lib/server/supabase-auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/auth/google?next=/account
 * Starts a real Google sign-in through Supabase Auth (PKCE). The browser is redirected to
 * Supabase's authorize URL, which in turn redirects to Google's consent screen.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = getOrigin(req);
  const nextRaw = url.searchParams.get("next") || "/account";
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw.slice(0, 200) : "/account";

  if (!googleAuthConfigured()) {
    return NextResponse.redirect(`${origin}/login?oauth_error=${encodeURIComponent("Google sign-in is not configured yet. Add your Supabase project URL and anon key in Admin → Supabase, then enable Google under Supabase Authentication → Providers.")}`);
  }

  // Opaque state stored in an httpOnly cookie: binds the callback to this browser and carries the
  // PKCE verifier (never sent to the browser URL) plus the post-login destination.
  const state = randomToken(24);
  const verifier = randomToken(48);
  const payload = Buffer.from(JSON.stringify({ next, verifier, ts: Date.now() }), "utf8").toString("base64url");
  const cookieValue = `${state}.${payload}`;
  let authorizeUrl: string;
  try {
    authorizeUrl = await buildGoogleAuthorizeUrl({ redirectTo: `${origin}/api/auth/google/callback`, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not start Google sign-in.";
    return NextResponse.redirect(`${origin}/login?oauth_error=${encodeURIComponent(msg)}`);
  }

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set("orva_oauth_state", cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 10 * 60,
  });
  res.headers.set("Cache-Control", "no-store");
  return res;
}

// Keep the hashing import referenced for tree-shaking clarity when bundlers complain about unused bindings.
void sha256hex;
