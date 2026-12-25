import "server-only";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { decryptJson, encryptJson, randomToken } from "./crypto";

export type SupabaseRuntimeConfig = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  databaseUrl: string;
};

export type RuntimeConfig = {
  supabase?: SupabaseRuntimeConfig;
  updatedAt?: string;
  updatedBy?: string;
};

export type SupabaseEffectiveConfig = {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  mediaBucket: string;
  privateBucket: string;
  sources: { url: "env" | "runtime" | "none"; anonKey: "env" | "runtime" | "none"; serviceRoleKey: "env" | "runtime" | "none" };
};

/**
 * Writable data directory. Serverless hosts such as Vercel have a read-only project
 * directory, so fall back to the OS temp directory there (ephemeral, not shared).
 */
function projectDataDirWritable(): boolean {
  const dir = path.join(process.cwd(), "data");
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveDataDir(): string {
  if (process.env.VERCEL) return path.join(os.tmpdir(), "orva-data");
  // Also fall back when the project directory is read-only (for example a build container).
  if (!projectDataDirWritable()) return path.join(os.tmpdir(), "orva-data");
  return path.join(process.cwd(), "data");
}

const DATA_DIR = resolveDataDir();
const CONFIG_FILE = path.join(DATA_DIR, "runtime-config.json");
const SECRET_FILE = path.join(DATA_DIR, ".app-secret");

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  } catch {
    /* read-only filesystem: callers handle write failures */
  }
}

/** APP_SECRET from env; otherwise a generated server-side key persisted with 0600 perms. */
export function getAppSecret(): string {
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 16) return process.env.APP_SECRET;
  ensureDataDir();
  try {
    const existing = fs.readFileSync(SECRET_FILE, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch {
    /* generate below */
  }
  const generated = randomToken(48);
  try {
    fs.writeFileSync(SECRET_FILE, generated, { encoding: "utf8", mode: 0o600 });
  } catch {
    /* read-only filesystem: use an in-memory secret for this process */
  }
  return generated;
}

export function getRuntimeConfig(): RuntimeConfig {
  try {
    const blob = fs.readFileSync(CONFIG_FILE, "utf8").trim();
    if (!blob) return {};
    return decryptJson<RuntimeConfig>(blob, getAppSecret()) ?? {};
  } catch {
    return {};
  }
}

export function saveRuntimeConfig(config: RuntimeConfig, adminEmail: string): void {
  ensureDataDir();
  const payload: RuntimeConfig = { ...config, updatedAt: new Date().toISOString(), updatedBy: adminEmail };
  const blob = encryptJson(payload, getAppSecret());
  fs.writeFileSync(CONFIG_FILE, blob, { encoding: "utf8", mode: 0o600 });
}

export function clearRuntimeConfigSupabase(): void {
  const current = getRuntimeConfig();
  delete current.supabase;
  ensureDataDir();
  fs.writeFileSync(CONFIG_FILE, encryptJson(current, getAppSecret()), { encoding: "utf8", mode: 0o600 });
}

function clean(v: string | undefined): string {
  return (v ?? "").trim();
}

/** Environment variables take precedence over runtime (admin-entered) configuration. */
export function getSupabaseConfig(): SupabaseEffectiveConfig {
  const rt = getRuntimeConfig().supabase;
  const envUrl = clean(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL);
  const envAnon = clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY);
  const envService = clean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  const rtUrl = clean(rt?.url);
  const url = envUrl || rtUrl;
  const anonKey = envAnon || clean(rt?.anonKey);
  const serviceRoleKey = envService || clean(rt?.serviceRoleKey);
  return {
    url: url.replace(/\/+$/, ""),
    anonKey,
    serviceRoleKey,
    mediaBucket: clean(process.env.SUPABASE_MEDIA_BUCKET) || "orva-media",
    privateBucket: clean(process.env.SUPABASE_PRIVATE_BUCKET) || "orva-private",
    sources: {
      url: envUrl ? "env" : rtUrl ? "runtime" : "none",
      anonKey: envAnon ? "env" : clean(rt?.anonKey) ? "runtime" : "none",
      serviceRoleKey: envService ? "env" : clean(rt?.serviceRoleKey) ? "runtime" : "none",
    },
  };
}

export function getDatabaseUrl(): string | null {
  const envUrl = clean(process.env.DATABASE_URL || process.env.SUPABASE_DB_URL);
  if (envUrl) return envUrl;
  const rt = getRuntimeConfig().supabase;
  const runtimeUrl = clean(rt?.databaseUrl);
  return runtimeUrl || null;
}

export function dataDir(...parts: string[]): string {
  ensureDataDir();
  return path.join(DATA_DIR, ...parts);
}

/** Secret key for signing anonymous guest tokens (cart, chat) — derived from app secret. */
export function guestSecret(): string {
  return crypto.createHash("sha256").update(`orva-guest:${getAppSecret()}`).digest("hex");
}

export function getSetupToken(): { token: string; source: "env" | "file" } {
  const env = clean(process.env.ADMIN_SETUP_TOKEN);
  if (env) return { token: env, source: "env" };
  const file = path.join(DATA_DIR, "admin-setup-token.txt");
  try {
    const existing = fs.readFileSync(file, "utf8").trim();
    if (existing) return { token: existing, source: "file" };
  } catch {
    /* create below */
  }
  ensureDataDir();
  const generated = crypto.randomBytes(18).toString("base64url");
  try {
    fs.writeFileSync(file, generated + "\n", { encoding: "utf8", mode: 0o600 });
  } catch {
    /* read-only filesystem: set ADMIN_SETUP_TOKEN in the environment instead */
  }
  return { token: generated, source: "file" };
}
