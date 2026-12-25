import { getDb, resetDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import {
  clearRuntimeConfigSupabase,
  getDatabaseUrl,
  getRuntimeConfig,
  getSupabaseConfig,
  saveRuntimeConfig,
  type SupabaseRuntimeConfig,
} from "@/lib/server/runtime-config";
import { bucketStats, ensureStorageBuckets, supabaseFetch, supabaseStorage } from "@/lib/server/storage";
import { getPaymentMode } from "@/lib/server/settings";
import { friendlyDbError, inspectDatabaseUrl } from "@/lib/server/db-url";

export const dynamic = "force-dynamic";

function maskSecret(value: string | undefined): string {
  const v = (value || "").trim();
  if (!v) return "";
  return `${v.slice(0, 6)}…${v.slice(-4)} (${v.length} chars)`;
}

function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? ":" + u.port : ""}${u.pathname && u.pathname !== "/" ? u.pathname : ""}`;
  } catch {
    return "(invalid URL)";
  }
}

function realtimeBrowserConfig(): { url: string; anonKey: string; topicPrefix: string } | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;
  return { url: cfg.url, anonKey: cfg.anonKey, topicPrefix: "orva" };
}

async function collectionCounts(): Promise<Record<string, number>> {
  const db = await getDb();
  const tables = ["products", "categories", "vendors", "orders", "payments", "customers", "support_conversations", "admins"];
  const out: Record<string, number> = {};
  for (const t of tables) {
    const r = await db.query<{ c: number }>(`SELECT count(*)::int AS c FROM ${t}`);
    out[t] = Number(r.rows[0]?.c ?? 0);
  }
  return out;
}

/** Full, secret-free health report for Supabase (database, storage, realtime, config sources). */
async function inspect() {
  const cfg = getSupabaseConfig();
  const rt = getRuntimeConfig();
  const pm = getPaymentMode();
  const checks: { id: string; label: string; ok: boolean; critical: boolean; detail: string }[] = [];
  const errors: string[] = [];

  // 1. Primary database (Supabase Postgres via DATABASE_URL, or local PGlite fallback)
  let dbKind = "unknown";
  let dbLabel = "unknown";
  let dbInfo: { version: string; database: string } | null = null;
  let dbLatency = 0;
  let dbError: string | null = null;
  try {
    const db = await getDb();
    dbKind = db.kind;
    dbLabel = db.label;
    const t0 = Date.now();
    dbInfo = await db.info();
    dbLatency = Date.now() - t0;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database connection failed";
    errors.push(`Database: ${dbError}`);
  }
  const usingExternalDb = dbKind === "postgres";
  checks.push({
    id: "database",
    label: "Database connection",
    ok: !dbError,
    critical: true,
    detail: dbError
      ? `Connection failed: ${dbError}`
      : usingExternalDb
        ? `Connected to PostgreSQL (${dbLatency} ms) — Supabase Postgres is the primary database.`
        : `Connected to the embedded local database (PGlite, ${dbLatency} ms). Set DATABASE_URL to your Supabase Postgres connection string to use Supabase as the primary database.`,
  });
  if (!usingExternalDb && !dbError) {
    checks.push({
      id: "primary_db",
      label: "Supabase Postgres is the primary database",
      ok: false,
      critical: false,
      detail: "The app is currently storing data in the embedded local PGlite database. Configure the Supabase Postgres connection string (DATABASE_URL) to make Supabase the central database.",
    });
  }

  // 2. API credentials
  const hasUrl = Boolean(cfg.url);
  const hasKeys = Boolean(cfg.anonKey && cfg.serviceRoleKey);
  checks.push({
    id: "credentials",
    label: "Supabase project URL + API keys",
    ok: hasUrl && hasKeys,
    critical: true,
    detail: hasUrl && hasKeys ? "Project URL, anon key and service-role key are configured on the server." : "Project URL, anon key and service-role key are required for Storage and Realtime.",
  });

  // 3. Storage buckets
  let buckets: Awaited<ReturnType<typeof bucketStats>> = [];
  let storageOk = false;
  if (hasUrl && cfg.serviceRoleKey) {
    try {
      buckets = await bucketStats();
      const media = buckets.find((b) => b.bucket === cfg.mediaBucket);
      const priv = buckets.find((b) => b.bucket === cfg.privateBucket);
      storageOk = Boolean(media?.exists && priv?.exists);
      const missing = buckets.filter((b) => !b.exists).map((b) => b.bucket);
      if (missing.length) errors.push(`Storage: bucket(s) missing — ${missing.join(", ")}`);
      checks.push({
        id: "storage",
        label: "Supabase Storage",
        ok: storageOk,
        critical: false,
        detail: storageOk
          ? `Buckets ready: ${cfg.mediaBucket} (${media?.fileCount ?? 0} files), ${cfg.privateBucket} (${priv?.fileCount ?? 0} files).`
          : `Storage API reachable but bucket(s) missing (${missing.join(", ") || "unknown"}). Use “Create buckets” or run supabase/migrations/0003_storage.sql.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Storage check failed";
      errors.push(`Storage: ${msg}`);
      checks.push({ id: "storage", label: "Supabase Storage", ok: false, critical: false, detail: `Storage check failed: ${msg}` });
    }
  } else {
    checks.push({ id: "storage", label: "Supabase Storage", ok: false, critical: false, detail: "Skipped — Supabase URL and service-role key are not configured. Uploads are stored on local disk under data/uploads." });
  }

  // 4. Realtime broadcast (server → Supabase Realtime)
  let realtimeOk = false;
  let realtimeDetail = "Skipped — Supabase URL and service-role key are not configured.";
  if (hasUrl && cfg.serviceRoleKey) {
    try {
      const s = supabaseStorage();
      const t0 = Date.now();
      const r = await supabaseFetch(s, "/realtime/v1/api/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ topic: "orva:health", event: "ping", payload: { at: new Date().toISOString() } }] }),
      });
      realtimeOk = r.ok;
      realtimeDetail = r.ok ? `Broadcast accepted by Supabase Realtime (${Date.now() - t0} ms).` : `Realtime broadcast failed (HTTP ${r.status}): ${r.data?.message || r.text.slice(0, 140)}`;
      if (!r.ok) errors.push(`Realtime: HTTP ${r.status}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Realtime check failed";
      errors.push(`Realtime: ${msg}`);
      realtimeDetail = `Realtime check failed: ${msg}`;
    }
  }
  checks.push({ id: "realtime", label: "Supabase Realtime", ok: realtimeOk, critical: false, detail: realtimeDetail });

  // 5. Supabase Auth — used only for "Continue with Google" OAuth. ORVA customer sessions stay its own.
  let authReachable = false;
  let authEmail = false;
  let authGoogle = false;
  let authDetail = "Skipped — Supabase URL and anon key are not configured. Google sign-in stays hidden on the storefront.";
  if (hasUrl && cfg.anonKey) {
    try {
      const r = await fetch(`${cfg.url.replace(/\/+$/, "")}/auth/v1/settings`, {
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${cfg.anonKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      const data: any = await r.json().catch(() => null);
      authReachable = r.ok && Boolean(data);
      authEmail = Boolean(data?.external?.email);
      authGoogle = Boolean(data?.external?.google);
      if (!r.ok) {
        authDetail = `Supabase Auth settings request failed (HTTP ${r.status}).`;
        errors.push(`Auth: HTTP ${r.status}`);
      } else if (authGoogle) {
        authDetail = `Supabase Auth is reachable. Email provider ${authEmail ? "enabled" : "disabled"}; Google provider enabled — remember to add ${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/api/auth/google/callback to Supabase Redirect URLs and configure the Google Client ID/Secret in Supabase.`;
      } else {
        authDetail = "Supabase Auth is reachable, but the Google provider is disabled. Enable Google in Supabase → Authentication → Providers (with a Google Cloud OAuth client) to show 'Continue with Google'.";
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Auth check failed";
      authDetail = `Could not reach Supabase Auth: ${msg}`;
      errors.push(`Auth: ${msg}`);
    }
  }
  checks.push({ id: "auth", label: "Supabase Auth (Google OAuth)", ok: authReachable && authGoogle, critical: false, detail: authDetail });

  let counts: Record<string, number> = {};
  try {
    counts = await collectionCounts();
  } catch {
    /* handled above */
  }

  const criticalOk = checks.filter((c) => c.critical).every((c) => c.ok);
  const optionalOk = checks.filter((c) => !c.critical).every((c) => c.ok);
  const health: "healthy" | "degraded" | "unconfigured" | "error" = dbError ? "error" : !hasUrl || !hasKeys ? "unconfigured" : criticalOk && optionalOk ? "healthy" : "degraded";
  const rtCfg = rt.supabase;
  const browser = realtimeBrowserConfig();

  return {
    health,
    checks,
    errors,
    database: {
      kind: dbKind,
      label: dbLabel,
      isSupabasePostgres: usingExternalDb,
      version: dbInfo?.version ?? null,
      name: dbInfo?.database ?? null,
      latencyMs: dbLatency,
      host: hostOf(getDatabaseUrl()),
      counts,
    },
    storage: {
      configured: hasUrl && Boolean(cfg.serviceRoleKey),
      provider: hasUrl && cfg.serviceRoleKey ? "supabase" : "local",
      buckets,
      mediaBucket: cfg.mediaBucket,
      privateBucket: cfg.privateBucket,
    },
    realtime: { configured: hasUrl && hasKeys, serverBroadcastOk: realtimeOk, browser },
    auth: {
      configured: Boolean(cfg.url && cfg.anonKey),
      reachable: authReachable,
      emailProviderEnabled: authEmail,
      googleProviderEnabled: authGoogle,
      googleSignInReady: Boolean(cfg.url && cfg.anonKey && authReachable && authGoogle),
      redirectUrl: `${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/api/auth/google/callback`,
      note: "ORVA customer sessions use ORVA's own httpOnly cookie sessions. Supabase Auth is used only to complete Google OAuth; no Supabase session is stored in the browser.",
    },
    config: {
      url: cfg.url,
      anonKeyMasked: maskSecret(cfg.anonKey),
      serviceRoleKeyMasked: maskSecret(cfg.serviceRoleKey),
      databaseHost: hostOf(getDatabaseUrl()),
      hasDatabaseUrl: Boolean(getDatabaseUrl()),
      sources: cfg.sources,
      hasRuntimeOverrides: Boolean(rtCfg),
      runtimeUpdatedAt: rt.updatedAt ?? null,
      runtimeUpdatedBy: rt.updatedBy ?? null,
    },
    env: {
      NEXT_PUBLIC_SUPABASE_URL: Boolean((process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim()),
      SUPABASE_ANON_KEY: Boolean((process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "").trim()),
      SUPABASE_SERVICE_ROLE_KEY: Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim()),
      SUPABASE_PUBLISHABLE_KEY: Boolean((process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim()),
      SUPABASE_SECRET_KEY: Boolean((process.env.SUPABASE_SECRET_KEY || "").trim()),
      DATABASE_URL: Boolean((process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "").trim()),
    },
    paymentMode: { mode: pm.mode, paystackMode: pm.paystackMode },
    serviceRoleKeyPolicy: "Server-only. The service-role key is encrypted at rest and is never sent to the browser or stored in browser storage. The browser only ever receives the public anon key needed for Realtime subscriptions.",
    migrationFiles: ["supabase/migrations/0001_init.sql", "supabase/migrations/0002_rls.sql", "supabase/migrations/0003_storage.sql"],
  };
}

/** GET /api/admin/supabase — connection status, health checks, setup state. */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin"]);
  return jsonOk(await inspect());
}, { csrf: false });

function looksLikeJwt(v: string): boolean {
  return /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(v);
}

function jwtRole(v: string): string | null {
  try {
    const payload = v.split(".")[1];
    const json = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return String(JSON.parse(json).role || "") || null;
  } catch {
    return null;
  }
}

async function testPostgresUrl(databaseUrl: string): Promise<{ ok: boolean; message: string; warning?: string }> {
  const check = inspectDatabaseUrl(databaseUrl);
  if (!check.ok) return { ok: false, message: check.error || "The connection string is not valid." };
  const { Client } = await import("pg");
  const client = new Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 8000,
    ssl: check.ssl ? { rejectUnauthorized: false } : undefined,
  });
  try {
    await client.connect();
    await client.query("SELECT 1");
    return { ok: true, message: "Connection succeeded.", warning: check.warning };
  } catch (err) {
    return { ok: false, message: friendlyDbError(err, databaseUrl) };
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** POST /api/admin/supabase { action: "test" | "save" | "clear" | "ensure_buckets", ... } */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin"]);
  const body = await readJson(req);
  const action = String(body.action || "test");

  if (action === "test") {
    const result = await inspect();
    return jsonOk({ ...result, message: result.health === "healthy" ? "All Supabase checks passed." : result.health === "unconfigured" ? "Supabase is not configured yet — the app is running on local fallbacks." : "Some checks need attention." });
  }

  if (action === "ensure_buckets") {
    const s = supabaseStorage();
    if (!s.configured) throw new ApiError(400, "Configure the Supabase URL and service-role key first.");
    const results = await ensureStorageBuckets(true);
    await audit(await getDb(), { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "supabase.buckets_ensured", entityType: "integration", entityId: "supabase", metadata: { results } });
    const result = await inspect();
    return jsonOk({ bucketResults: results, ...result, message: results.every((r) => r.ok) ? "Storage buckets are ready." : "Some buckets could not be created — see details." });
  }

  if (action === "clear") {
    clearRuntimeConfigSupabase();
    await resetDb();
    const result = await inspect();
    await audit(await getDb(), { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "supabase.runtime_config_cleared", entityType: "integration", entityId: "supabase" });
    return jsonOk({ ...result, message: "Saved runtime credentials were removed. Environment variables (if set) remain in effect." });
  }

  if (action === "save") {
    const existing: SupabaseRuntimeConfig = { url: "", anonKey: "", serviceRoleKey: "", databaseUrl: "", ...(getRuntimeConfig().supabase || {}) };
    const next: SupabaseRuntimeConfig = { ...existing };
    const changed: string[] = [];

    if (typeof body.url === "string" && body.url.trim()) {
      const url = body.url.trim().replace(/\/+$/, "");
      if (!/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(:\d+)?$/i.test(url)) throw new ApiError(400, "Project URL must be a valid https:// URL (for example https://your-project.supabase.co).");
      if (next.url !== url) { next.url = url; changed.push("url"); }
    }
    if (typeof body.anonKey === "string" && body.anonKey.trim()) {
      const key = body.anonKey.trim();
      if (key.length < 20 || /\s/.test(key)) throw new ApiError(400, "The anon key does not look valid.");
      if (looksLikeJwt(key) && jwtRole(key) === "service_role") throw new ApiError(400, "That looks like a service-role key. Paste the public anon key in the anon key field instead.");
      if (key.startsWith("sb_secret_")) throw new ApiError(400, "That looks like a secret key. The anon field needs the publishable/anon key.");
      if (next.anonKey !== key) { next.anonKey = key; changed.push("anonKey"); }
    }
    if (typeof body.serviceRoleKey === "string" && body.serviceRoleKey.trim()) {
      const key = body.serviceRoleKey.trim();
      if (key.length < 20 || /\s/.test(key)) throw new ApiError(400, "The service-role key does not look valid.");
      if (looksLikeJwt(key) && jwtRole(key) === "anon") throw new ApiError(400, "That is an anon key. The service-role field needs the secret service_role key (server-only).");
      if (next.serviceRoleKey !== key) { next.serviceRoleKey = key; changed.push("serviceRoleKey"); }
    }
    if (next.anonKey && next.serviceRoleKey && next.anonKey === next.serviceRoleKey) throw new ApiError(400, "The anon key and service-role key must be different keys.");
    if (typeof body.databaseUrl === "string" && body.databaseUrl.trim()) {
      const check = inspectDatabaseUrl(body.databaseUrl);
      if (!check.ok) throw new ApiError(400, `Database URL is not valid: ${check.error} Nothing was saved.`);
      const dsn = check.url;
      if (next.databaseUrl !== dsn) {
        // Verify connectivity BEFORE saving so a typo can never take the live site down.
        const ping = await testPostgresUrl(dsn);
        if (!ping.ok) throw new ApiError(400, `Could not connect to that Postgres database: ${ping.message} Nothing was saved.`);
        next.databaseUrl = dsn;
        changed.push("databaseUrl");
      }
    }
    if (body.removeDatabaseUrl === true && next.databaseUrl) { next.databaseUrl = ""; changed.push("databaseUrl (removed)"); }
    if (body.removeUrl === true && next.url) { next.url = ""; changed.push("url (removed)"); }
    if (body.removeAnonKey === true && next.anonKey) { next.anonKey = ""; changed.push("anonKey (removed)"); }
    if (body.removeServiceRoleKey === true && next.serviceRoleKey) { next.serviceRoleKey = ""; changed.push("serviceRoleKey (removed)"); }
    if (changed.length === 0) throw new ApiError(400, "No changes were submitted.");
    if (!next.url && (next.anonKey || next.serviceRoleKey)) throw new ApiError(400, "Add the Supabase project URL together with the API keys.");

    saveRuntimeConfig({ ...getRuntimeConfig(), supabase: next }, admin.email);
    if (changed.some((c) => c.startsWith("databaseUrl"))) await resetDb();
    let bootstrapped = true;
    let bootstrapError: string | undefined;
    try {
      await getDb();
    } catch (err) {
      bootstrapped = false;
      bootstrapError = err instanceof Error ? err.message : "Database initialisation failed";
    }
    await audit(await getDb(), { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "supabase.runtime_config_saved", entityType: "integration", entityId: "supabase", metadata: { changed } });
    const result = await inspect();
    const envShadow = (changed.includes("url") && result.config.sources.url === "env") || (changed.includes("anonKey") && result.config.sources.anonKey === "env") || (changed.includes("serviceRoleKey") && result.config.sources.serviceRoleKey === "env") || (changed.includes("databaseUrl") && result.env.DATABASE_URL);
    return jsonOk({
      saved: true,
      changed,
      bootstrapped,
      bootstrapError,
      ...result,
      message: !bootstrapped
        ? `Configuration saved, but the database could not be initialised: ${bootstrapError}`
        : envShadow
          ? "Saved securely. Note: environment variables override saved values for some fields — remove the env vars to use the credentials entered here."
          : "Supabase configuration saved securely on the server.",
    });
  }

  throw new ApiError(400, "Unknown Supabase action.");
});

