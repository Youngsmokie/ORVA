import "server-only";
import { getSupabaseConfig } from "./runtime-config";

/**
 * Supabase Auth bridge for "Continue with Google".
 *
 * ORVA keeps its own customer sessions (httpOnly cookie, server-side session rows) so the rest
 * of the app does not depend on Supabase being configured. When a Supabase project URL and anon
 * key are configured (env or Admin → Supabase), a real OAuth authorisation URL is obtained from
 * Supabase's `/auth/v1/authorize` endpoint. Supabase and Google handle the account; ORVA only
 * exchanges the one-time PKCE code for the verified Google identity, then provisions/links the
 * local customer record and starts a normal ORVA session.
 *
 * Nothing is shown in the UI unless both the Supabase URL and anon key are present.
 */

export type SupabaseAuthConfig = { url: string; anonKey: string };

export function getSupabaseAuthConfig(): SupabaseAuthConfig | null {
  const cfg = getSupabaseConfig();
  const url = (cfg.url || "").replace(/\/+$/, "");
  const anonKey = (cfg.anonKey || "").trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function googleAuthConfigured(): boolean {
  return Boolean(getSupabaseAuthConfig());
}

function safeMessage(text: string, fallback: string): string {
  try {
    const parsed = JSON.parse(text);
    const msg = parsed?.msg || parsed?.error_description || parsed?.error || parsed?.message;
    return typeof msg === "string" && msg.trim() ? msg.trim().slice(0, 200) : fallback;
  } catch {
    return text.trim().slice(0, 200) || fallback;
  }
}

/** Ask Supabase for the Google OAuth URL. Returns the URL the browser must be redirected to. */
export async function buildGoogleAuthorizeUrl(opts: { redirectTo: string; state: string; codeChallenge?: string }): Promise<string> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) throw new Error("Google sign-in is not configured yet. Add your Supabase project URL and anon key first.");
  const url = new URL(`${cfg.url}/auth/v1/authorize`);
  url.searchParams.set("provider", "google");
  url.searchParams.set("redirect_to", opts.redirectTo);
  url.searchParams.set("state", opts.state);
  if (opts.codeChallenge) {
    url.searchParams.set("code_challenge", opts.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    throw new Error(`Could not reach Supabase Auth: ${err instanceof Error ? err.message : "network error"}`);
  }
  const location = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && location) return location;
  const text = await res.text().catch(() => "");
  let attempted: string | null = null;
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed?.url === "string" && /^https?:\/\//.test(parsed.url)) attempted = parsed.url;
  } catch {
    /* not JSON */
  }
  if (res.ok && attempted) return attempted;
  throw new Error(safeMessage(text, `Supabase Auth refused the Google sign-in request (HTTP ${res.status}). Enable Google under Supabase → Authentication → Providers.`));
}

export type SupabaseIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
};

/** Exchange the one-time PKCE auth code from the OAuth callback for the verified Supabase user. */
export async function exchangeSupabaseCode(opts: { code: string; codeVerifier: string }): Promise<SupabaseIdentity> {
  const cfg = getSupabaseAuthConfig();
  if (!cfg) throw new Error("Google sign-in is not configured.");
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ auth_code: opts.code, code_verifier: opts.codeVerifier }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    throw new Error(`Could not reach Supabase Auth: ${err instanceof Error ? err.message : "network error"}`);
  }
  const text = await res.text().catch(() => "");
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* handled below */
  }
  if (!res.ok || !data?.user) throw new Error(safeMessage(text, `Google sign-in could not be completed (HTTP ${res.status}).`));
  const user = data.user;
  const meta = (user.user_metadata || {}) as Record<string, any>;
  const email = String(user.email || meta.email || "").trim().toLowerCase();
  const sub = String(user.id || "").trim();
  if (!sub) throw new Error("Supabase did not return a user id for this Google account.");
  if (!email) throw new Error("Google did not share an email address for this account. Use a Google account with an email address, or sign in with email and password.");
  const provider = String(data?.user?.app_metadata?.provider || "").toLowerCase();
  const identities: any[] = Array.isArray(user.identities) ? user.identities : [];
  const isGoogle = provider === "google" || identities.some((i) => String(i?.provider || "").toLowerCase() === "google");
  if (!isGoogle) throw new Error("This sign-in was not completed through Google.");
  const fullName = String(meta.full_name || meta.name || "").trim();
  let firstName = String(meta.given_name || "").trim();
  let lastName = String(meta.family_name || "").trim();
  if (!firstName && fullName) {
    const parts = fullName.split(/\s+/).filter(Boolean);
    firstName = parts.shift() || "";
    lastName = lastName || parts.join(" ");
  }
  if (!firstName) firstName = email.split("@")[0].replace(/[._-]+/g, " ").trim().split(/\s+/)[0] || "ORVA";
  if (!lastName) lastName = "Customer";
  const verified = Boolean(user.email_confirmed_at || user.confirmed_at || user.email_verified || meta.email_verified);
  return {
    sub,
    email,
    emailVerified: verified,
    firstName: firstName.slice(0, 80),
    lastName: lastName.slice(0, 80),
    fullName: fullName.slice(0, 160),
    avatarUrl: typeof meta.avatar_url === "string" && /^https?:\/\//.test(meta.avatar_url) ? meta.avatar_url.slice(0, 500) : typeof meta.picture === "string" && /^https?:\/\//.test(meta.picture) ? meta.picture.slice(0, 500) : null,
  };
}
