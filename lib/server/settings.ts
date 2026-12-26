import "server-only";
import type { Db, Queryable } from "./db";
import {
  CURRENCY,
  DEFAULT_COMMERCE,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_SITE,
  type CommerceSettings,
  type NotificationSettings,
  type PublicSettings,
  type SiteSettings,
} from "../shared";

type SettingsRow = { key: string; value: any };

function mergeSection<T extends object>(defaults: T, stored: unknown): T {
  if (!stored || typeof stored !== "object") return { ...defaults };
  const out: any = { ...defaults };
  for (const [k, v] of Object.entries(stored as Record<string, unknown>)) {
    if (v !== undefined && v !== null && k in defaults) {
      const dv = (defaults as any)[k];
      if (dv && typeof dv === "object" && !Array.isArray(dv) && typeof v === "object") out[k] = { ...dv, ...(v as object) };
      else out[k] = v;
    }
  }
  return out;
}

export type AllSettings = { site: SiteSettings; commerce: CommerceSettings; notifications: NotificationSettings };

export async function getSettings(db?: Queryable): Promise<AllSettings> {
  const q: Queryable = db ?? (await getDbLazy());
  const res = await q.query<SettingsRow>("SELECT key, value FROM settings WHERE key IN ('site','commerce','notifications')");
  const map = new Map(res.rows.map((r) => [r.key, r.value]));
  return {
    site: mergeSection(DEFAULT_SITE, map.get("site")),
    commerce: mergeSection(DEFAULT_COMMERCE, map.get("commerce")),
    notifications: mergeSection(DEFAULT_NOTIFICATIONS, map.get("notifications")),
  };
}

async function getDbLazy(): Promise<Db> {
  const { getDb } = await import("./db");
  return getDb();
}

export async function saveSettings(db: Queryable, patch: Partial<AllSettings>): Promise<AllSettings> {
  for (const key of ["site", "commerce", "notifications"] as const) {
    const value = patch[key];
    if (!value) continue;
    await db.query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
  }
  return getSettings(db);
}

/* ------------------------------------------------------------ payment mode --- */
export type PaymentModeInfo = {
  mode: "paystack" | "mock" | "unconfigured";
  paystackMode: "live" | "test" | "mock" | "unconfigured";
  secretKey: string;
  publicKey: string;
  mockAllowed: boolean;
};

export function getPaymentMode(): PaymentModeInfo {
  const secretKey = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  const publicKey = (process.env.PAYSTACK_PUBLIC_KEY || "").trim();
  // Mock payments (no real money moves) are OFF by default in production.
  // They run only when ALLOW_MOCK_PAYMENTS is explicitly "true" (or "1").
  // Outside production (local dev/test), mock is ON unless set to "false" (or "0").
  const isProduction = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  const flag = (process.env.ALLOW_MOCK_PAYMENTS || "").trim().toLowerCase();
  const mockAllowed = flag === "true" || flag === "1" ? true : flag === "false" || flag === "0" ? false : !isProduction;
  if (secretKey) {
    const paystackMode = secretKey.startsWith("sk_live_") ? "live" : secretKey.startsWith("sk_test_") ? "test" : "test";
    // Production safety: never accept a live key accidentally outside production? Key prefix decides.
    return { mode: "paystack", paystackMode, secretKey, publicKey, mockAllowed };
  }
  if (mockAllowed) return { mode: "mock", paystackMode: "mock", secretKey: "", publicKey: "", mockAllowed };
  return { mode: "unconfigured", paystackMode: "unconfigured", secretKey: "", publicKey: "", mockAllowed };
}

export async function getPublicSettings(db?: Queryable): Promise<PublicSettings> {
  const s = await getSettings(db);
  const pm = getPaymentMode();
  return {
    site: s.site,
    commerce: { ...s.commerce, currency: s.commerce.currency || CURRENCY },
    notifications: s.notifications,
    paymentMode: pm.mode === "paystack" ? "paystack" : "mock",
    paystackMode: pm.paystackMode,
  };
}
