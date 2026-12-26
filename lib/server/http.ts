import "server-only";
import { NextResponse } from "next/server";

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, ...(data as object) }, { status });
}

export function jsonError(status: number, error: string, details?: unknown) {
  return NextResponse.json({ ok: false, error, ...(details !== undefined ? { details } : {}) }, { status });
}

export async function readJson<T = Record<string, any>>(req: Request): Promise<T> {
  try {
    const data = await req.json();
    if (!data || typeof data !== "object") throw new Error("not object");
    return data as T;
  } catch {
    throw new ApiError(400, "Invalid request body.");
  }
}

/** CSRF defence for cookie-authenticated mutations: any Origin header must be same-origin. */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(req.url).origin);
  } catch {
    /* ignore */
  }
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  const appUrl = (process.env.APP_URL || "").replace(/\/+$/, "");
  if (appUrl) allowed.add(appUrl);
  if (!allowed.has(origin.replace(/\/+$/, ""))) {
    throw new ApiError(403, "Request blocked: origin not allowed.");
  }
}

type Handler = (req: Request, ctx: any) => Promise<Response> | Response;

/** Wrap a route handler with consistent error handling and origin checks on mutations. */
export function route(handler: Handler, opts: { csrf?: boolean } = {}) {
  return async (req: Request, ctx: any) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD" && opts.csrf !== false) {
        assertSameOrigin(req);
      }
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) return jsonError(err.status, err.message, err.details);
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[orva:api] ${req.method} ${safePath(req.url)} failed:`, message);
      const dbIssue = /ECONNREFUSED|ENOTFOUND|connection|timeout|terminating|PGlite|password authentication|does not exist/i.test(message);
      return jsonError(
        dbIssue ? 503 : 500,
        dbIssue ? "A backend service is temporarily unavailable. Please try again in a moment." : "Something went wrong. Please try again.",
      );
    }
  };
}

function safePath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/**
 * True only outside production when email delivery is not configured.
 * Reset and verification links may be returned to the browser ONLY in that case.
 * In production they must never be sent to the browser.
 */
export function devLinksAllowed(): boolean {
  return !process.env.RESEND_API_KEY && process.env.NODE_ENV !== "production";
}

export function getClientIp(req: Request): string {
  const h = req.headers;
  return (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

export function getOrigin(req: Request): string {
  const appUrl = (process.env.APP_URL || "").replace(/\/+$/, "");
  if (appUrl) return appUrl;
  try {
    return new URL(req.url).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function isSecureRequest(req: Request): boolean {
  const appUrl = process.env.APP_URL || "";
  if (appUrl.startsWith("https://")) return true;
  if (req.headers.get("x-forwarded-proto") === "https") return true;
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}
