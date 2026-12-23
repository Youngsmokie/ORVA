import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Db, Queryable } from "./db";
import { ApiError, getClientIp, isSecureRequest } from "./http";
import { newId, randomToken, sha256hex } from "./crypto";
import type { AdminRole } from "../shared";

export type Audience = "customer" | "vendor" | "admin" | "rider";

const COOKIE_NAME: Record<Audience, string> = {
  customer: "orva_session",
  vendor: "orva_vendor_session",
  admin: "orva_admin_session",
  rider: "orva_rider_session",
};

const SESSION_TTL: Record<Audience, number> = {
  customer: 60 * 60 * 24 * 30,
  vendor: 60 * 60 * 24 * 14,
  admin: 60 * 60 * 12,
  rider: 60 * 60 * 24 * 7,
};

async function getDbLazy(): Promise<Db> {
  const { getDb } = await import("./db");
  return getDb();
}

/* --------------------------------------------------------------- sessions --- */
export async function createSession(db: Queryable, audience: Audience, actorId: string, req: Request): Promise<string> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL[audience] * 1000);
  await db.query(
    `INSERT INTO sessions (token_hash, audience, actor_id, ip, user_agent, expires_at) VALUES ($1,$2,$3,$4,$5,$6)`,
    [sha256hex(token), audience, actorId, getClientIp(req), (req.headers.get("user-agent") || "").slice(0, 250), expiresAt],
  );
  return token;
}

export async function setSessionCookie(audience: Audience, token: string, req: Request): Promise<void> {
  const jar = await cookies();
  jar.set(COOKIE_NAME[audience], token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: SESSION_TTL[audience],
  });
}

export async function startSession(db: Queryable, audience: Audience, actorId: string, req: Request): Promise<void> {
  const token = await createSession(db, audience, actorId, req);
  await setSessionCookie(audience, token, req);
}

export async function endSession(audience: Audience, db?: Queryable): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME[audience])?.value;
  if (token) {
    const q = db ?? (await getDbLazy());
    await q.query("UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL", [sha256hex(token)]);
  }
  jar.set(COOKIE_NAME[audience], "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

export async function revokeAllSessions(db: Queryable, audience: Audience, actorId: string): Promise<void> {
  await db.query("UPDATE sessions SET revoked_at = now() WHERE audience = $1 AND actor_id = $2 AND revoked_at IS NULL", [audience, actorId]);
}

async function resolveSession<T>(audience: Audience, loader: (db: Db, actorId: string) => Promise<T | null>): Promise<T | null> {
  let token: string | undefined;
  try {
    const jar = await cookies();
    token = jar.get(COOKIE_NAME[audience])?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    const db = await getDbLazy();
    const s = await db.query<{ actor_id: string }>(
      "SELECT actor_id FROM sessions WHERE token_hash = $1 AND audience = $2 AND revoked_at IS NULL AND expires_at > now()",
      [sha256hex(token), audience],
    );
    if (!s.rows[0]) return null;
    return await loader(db, s.rows[0].actor_id);
  } catch (err) {
    console.error("[orva:auth] session resolution failed", err instanceof Error ? err.message : err);
    return null;
  }
}

export type CustomerSession = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  email_verified_at: string | null;
  status: string;
  created_at: string;
};

export type VendorSession = {
  id: string;
  slug: string;
  owner_name: string;
  business_name: string;
  email: string;
  phone: string;
  description: string;
  business_category: string;
  location: string;
  city: string | null;
  region: string | null;
  business_reg_no: string | null;
  tin: string | null;
  website: string | null;
  logo_url: string | null;
  status: "pending" | "more_info" | "approved" | "rejected" | "suspended";
  status_note: string | null;
  settlement_bank_code: string | null;
  settlement_bank_name: string | null;
  settlement_account_number: string | null;
  settlement_account_name: string | null;
  payout_currency: string;
  commission_rate: string | number | null;
  paystack_subaccount_code: string | null;
  email_verified_at: string | null;
  approved_at: string | null;
  created_at: string;
};

export type AdminSession = {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  is_active: boolean;
  totp_enabled: boolean;
  last_login_at: string | null;
  created_at: string;
};

export type RiderSession = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  vehicle: string | null;
  zone: string | null;
  status: "active" | "suspended";
  notes: string | null;
  last_login_at: string | null;
  created_at: string;
};

export const getCurrentCustomer = cache(async (): Promise<CustomerSession | null> =>
  resolveSession<CustomerSession>("customer", async (db, id) => {
    const r = await db.query<CustomerSession>(
      "SELECT id, first_name, last_name, email, phone, email_verified_at, status, created_at FROM customers WHERE id = $1",
      [id],
    );
    return r.rows[0] ?? null;
  }),
);

export const getCurrentVendor = cache(async (): Promise<VendorSession | null> =>
  resolveSession<VendorSession>("vendor", async (db, id) => {
    const r = await db.query<VendorSession>(
      `SELECT id, slug, owner_name, business_name, email, phone, description, business_category, location, city, region,
              business_reg_no, tin, website, logo_url, status, status_note, settlement_bank_code, settlement_bank_name,
              settlement_account_number, settlement_account_name, payout_currency, commission_rate, paystack_subaccount_code,
              email_verified_at, approved_at, created_at
       FROM vendors WHERE id = $1`,
      [id],
    );
    return r.rows[0] ?? null;
  }),
);

export const getCurrentRider = cache(async (): Promise<RiderSession | null> =>
  resolveSession<RiderSession>("rider", async (db, id) => {
    const r = await db.query<RiderSession>(
      "SELECT id, name, phone, email, vehicle, zone, status, notes, last_login_at, created_at FROM riders WHERE id = $1",
      [id],
    );
    const rider = r.rows[0] ?? null;
    return rider && rider.status === "active" ? rider : null;
  }),
);

export const getCurrentAdmin = cache(async (): Promise<AdminSession | null> =>
  resolveSession<AdminSession>("admin", async (db, id) => {
    const r = await db.query<AdminSession>(
      "SELECT id, name, email, role, is_active, totp_enabled, last_login_at, created_at FROM admins WHERE id = $1 AND is_active = TRUE",
      [id],
    );
    return r.rows[0] ?? null;
  }),
);

/* ------------------------------------------------------------- guard rails --- */
export async function requireCustomer(): Promise<CustomerSession> {
  const c = await getCurrentCustomer();
  if (!c) throw new ApiError(401, "Please sign in to continue.");
  if (c.status !== "active") throw new ApiError(403, "Your account has been suspended. Please contact support.");
  return c;
}

export async function requireVendor(): Promise<VendorSession> {
  const v = await getCurrentVendor();
  if (!v) throw new ApiError(401, "Please sign in to your vendor account.");
  return v;
}

export async function requireApprovedVendor(): Promise<VendorSession> {
  const v = await requireVendor();
  if (v.status !== "approved") {
    const msg: Record<string, string> = {
      pending: "Your vendor application is still under review.",
      more_info: "ORVA has requested more information before your store can go live.",
      rejected: "Your vendor application was not approved.",
      suspended: "Your vendor account is suspended. Please contact ORVA support.",
    };
    throw new ApiError(403, msg[v.status] || "Your vendor account is not active.");
  }
  return v;
}

export async function requireAdmin(roles?: AdminRole[]): Promise<AdminSession> {
  const a = await getCurrentAdmin();
  if (!a) throw new ApiError(401, "Administrator sign-in required.");
  if (roles && roles.length > 0 && !roles.includes(a.role)) {
    throw new ApiError(403, "You do not have permission to perform this action.");
  }
  return a;
}

/* -------------------------------------------------------------- rate limit --- */
export async function rateLimit(
  db: Queryable,
  opts: { scope: string; identifier: string; max: number; windowSec: number },
): Promise<void> {
  const r = await db.query<{ c: number; first: string | null }>(
    `SELECT count(*)::int AS c, min(created_at) AS first FROM login_attempts
     WHERE scope = $1 AND identifier = $2 AND success = FALSE AND created_at > now() - ($3::int * interval '1 second')`,
    [opts.scope, opts.identifier, opts.windowSec],
  );
  const c = Number(r.rows[0]?.c ?? 0);
  if (c >= opts.max) {
    const first = r.rows[0]?.first ? new Date(r.rows[0].first).getTime() : Date.now();
    const retrySec = Math.max(30, Math.ceil((first + opts.windowSec * 1000 - Date.now()) / 1000));
    throw new ApiError(429, `Too many attempts. Please try again in ${Math.ceil(retrySec / 60)} minute(s).`, { retryAfterSec: retrySec });
  }
}

export async function recordAttempt(db: Queryable, scope: string, identifier: string, req: Request, success: boolean): Promise<void> {
  await db.query("INSERT INTO login_attempts (id, scope, identifier, ip, success) VALUES ($1,$2,$3,$4,$5)", [
    newId("att"),
    scope,
    identifier.slice(0, 200),
    getClientIp(req),
    success,
  ]);
  if (success) {
    await db.query("DELETE FROM login_attempts WHERE scope = $1 AND identifier = $2 AND success = FALSE", [scope, identifier.slice(0, 200)]);
  }
}

/* ------------------------------------------------------------------ audit --- */
export async function audit(
  db: Queryable,
  entry: {
    actorType: "customer" | "vendor" | "admin" | "rider" | "system";
    actorId?: string | null;
    actorEmail?: string | null;
    action: string;
    entityType?: string;
    entityId?: string | null;
    metadata?: Record<string, unknown>;
    ip?: string | null;
  },
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO audit_logs (id, actor_type, actor_id, actor_email, action, entity_type, entity_id, metadata, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        newId("aud"),
        entry.actorType,
        entry.actorId ?? null,
        entry.actorEmail ?? null,
        entry.action,
        entry.entityType ?? null,
        entry.entityId ?? null,
        entry.metadata ? JSON.stringify(entry.metadata) : null,
        entry.ip ?? null,
      ],
    );
  } catch (err) {
    console.error("[orva:audit] failed to write audit log", err instanceof Error ? err.message : err);
  }
}
