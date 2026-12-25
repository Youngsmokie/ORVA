/* Server-side validation and error messages for Postgres connection strings. */

export type DbUrlCheck = {
  ok: boolean;
  /** Normalised URL (trimmed, quotes removed) when parsing succeeded. */
  url: string;
  host?: string;
  port?: string;
  user?: string;
  ssl?: boolean;
  warning?: string;
  error?: string;
};

const PLACEHOLDER_RE =
  /\[(?:your[-_ ]?)?(?:database[-_ ]?)?(?:password|pass|project[-_ ]?ref|ref|region|host)\]/i;

/** Returns true when the value still looks like a copied documentation placeholder. */
function hasPlaceholder(value: string): boolean {
  return PLACEHOLDER_RE.test(value) || /YOUR-DATABASE-PASSWORD|YOUR-PASSWORD|<your[-_ ]|your-project\.supabase\.co/i.test(value);
}

function decodePassword(rawPassword: string): { value: string; badEncoding: boolean } {
  try {
    return { value: decodeURIComponent(rawPassword), badEncoding: false };
  } catch {
    return { value: rawPassword, badEncoding: true };
  }
}

/**
 * Validate a Postgres connection string before it is used or saved.
 * Never includes the password in its returned messages.
 */
export function inspectDatabaseUrl(input: string): DbUrlCheck {
  let raw = String(input ?? "").trim();
  if (!raw) return { ok: false, url: "", error: "Database URL is empty." };

  // Accept strings copied with a psql prefix or surrounding quotes.
  raw = raw.replace(/^psql\s+/i, "").trim();
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
    raw = raw.slice(1, -1).trim();
  }

  if (!/^postgres(ql)?:\/\//i.test(raw)) {
    return {
      ok: false,
      url: raw,
      error: "Database URL must start with postgresql://. Copy the connection string from Supabase: Project Settings → Database → Connection string.",
    };
  }

  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    const hint = raw.includes("[") || raw.includes("]")
      ? "The connection string contains square brackets. Replace placeholders like [YOUR-DATABASE-PASSWORD] and [YOUR-PROJECT-REF] with real values from Supabase."
      : "A password with special characters (@ # / ? % & : [ ]) must be URL-encoded. Check the host has no spaces or placeholders.";
    return { ok: false, url: raw, error: `The connection string is not a valid URL. ${hint}` };
  }

  if (!/^(postgres|postgresql):$/i.test(u.protocol)) {
    return { ok: false, url: raw, error: "Database URL must use the postgresql:// scheme." };
  }

  const host = u.hostname.toLowerCase();
  const user = decodeURIComponent(u.username || "");
  const rawPassword = u.password || "";
  const { value: password, badEncoding } = decodePassword(rawPassword);

  if (!host) {
    return { ok: false, url: raw, host, error: "The connection string has no host name." };
  }
  if (hasPlaceholder(host) || host.includes("[") || host.includes("]") || /\s/.test(host)) {
    return {
      ok: false,
      url: raw,
      host,
      error: `The host name "${host}" is a placeholder or is not valid. Replace it with your real Supabase pooler host, for example aws-0-<region>.pooler.supabase.com.`,
    };
  }
  if (hasPlaceholder(user)) {
    return { ok: false, url: raw, host, error: "The user name in the connection string is still a placeholder. On the session pooler it must be postgres.<project-ref>." };
  }
  if (!rawPassword) {
    return { ok: false, url: raw, host, user, error: "The connection string has no password. Add the database password from Supabase Dashboard → Project Settings → Database." };
  }
  if (badEncoding) {
    return {
      ok: false,
      url: raw,
      host,
      user,
      error: "The password contains a '%' sign that is not valid URL encoding. URL-encode the password (for example % → %25, @ → %40, # → %23) and try again.",
    };
  }
  if (hasPlaceholder(password)) {
    return {
      ok: false,
      url: raw,
      host,
      user,
      error: "The password is still the placeholder text. Replace it with your real database password from Supabase Dashboard → Project Settings → Database (you can reset the password there if you do not have it). URL-encode special characters such as @ # / ? % & : [ ] before saving.",
    };
  }

  const port = u.port || "5432";
  const ssl = !/^(localhost|127\.0\.0\.1|::1)$/.test(host);
  let warning: string | undefined;

  if (/^db\.[a-z0-9]+\.supabase\.co$/.test(host)) {
    warning =
      "You are using the direct Supabase host (db.<ref>.supabase.co). It is often IPv6-only and can fail with getaddrinfo ENOTFOUND on some networks and on Vercel. Use the Session pooler string: postgresql://postgres.<ref>:<password>@aws-<n>-<region>.pooler.supabase.com:5432/postgres.";
  } else if (host.endsWith(".pooler.supabase.com")) {
    if (!/^postgres\.[a-z0-9]+$/i.test(user)) {
      return {
        ok: false,
        url: raw,
        host,
        user,
        error: "The Supabase pooler needs the user name postgres.<project-ref> (for example postgres.abcd1234), not just postgres. Copy the Session pooler string from Supabase → Connect.",
      };
    }
    if (port !== "5432" && port !== "6543") {
      return { ok: false, url: raw, host, user, port, error: "The Supabase pooler uses port 5432 (session mode) or 6543 (transaction mode)." };
    }
  }

  return { ok: true, url: raw, host, port, user, ssl, warning };
}

/** Turn raw pg/driver errors into a clear message. Never echoes the password. */
export function friendlyDbError(error: unknown, databaseUrl?: string | null): string {
  const original = error instanceof Error ? error.message : String(error ?? "Connection failed");
  let message = original;

  // Remove any password that the driver or URL may have copied into the error.
  if (databaseUrl) {
    try {
      const u = new URL(databaseUrl);
      const rawPass = u.password || "";
      for (const candidate of [rawPass, decodeURIComponent(rawPass)]) {
        if (candidate && candidate.length >= 4) message = message.split(candidate).join("***");
      }
    } catch {
      /* ignore */
    }
  }

  const code = (error as { code?: string } | null)?.code || "";
  if (/ENOTFOUND/i.test(message) || code === "ENOTFOUND") {
    return "Host name not found (DNS lookup failed). Check the host in the connection string. For Supabase on Vercel, use the Session pooler host (aws-<n>-<region>.pooler.supabase.com), not db.<ref>.supabase.co and not a placeholder.";
  }
  if (/EAI_AGAIN/i.test(message) || code === "EAI_AGAIN") {
    return "The host name could not be looked up (temporary DNS failure). Try again in a moment.";
  }
  if (/ECONNREFUSED/i.test(message) || code === "ECONNREFUSED") {
    return "The host was found, but the database refused the connection on that port. Check the port (5432 for session pooler) and that the project is active in Supabase.";
  }
  if (/ETIMEDOUT|timeout|Connection terminated due to connection timeout/i.test(message) || code === "ETIMEDOUT") {
    return "The database connection timed out. Check your network, the port, and that the Supabase project is not paused.";
  }
  if (/password authentication failed|28P01/i.test(message) || code === "28P01") {
    return "The database rejected the password. Copy the password from Supabase Project Settings → Database and URL-encode special characters such as @ # / ? % & : [ ].";
  }
  if (/Tenant or user not found/i.test(message)) {
    return "The pooler did not find that project or user. Use the exact Session pooler string from Supabase → Connect (user postgres.<project-ref> and the matching pooler region).";
  }
  if (/self[- ]signed certificate|SSL/i.test(message)) {
    return "The SSL handshake with the database failed. Keep ?sslmode=require in the connection string.";
  }
  return message;
}
