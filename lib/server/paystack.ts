import "server-only";
import { hmacSha512Hex, timingSafeEqualStr } from "./crypto";

const BASE = "https://api.paystack.co";

export class PaystackError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;
  constructor(message: string, statusCode = 502, code = "paystack_error", details?: unknown) {
    super(message);
    this.name = "PaystackError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function paystackSecretKey(): string {
  const key = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!key) throw new PaystackError("Paystack is not configured (PAYSTACK_SECRET_KEY is missing).", 503, "not_configured");
  return key;
}

export function paystackIsConfigured(): boolean {
  return Boolean((process.env.PAYSTACK_SECRET_KEY || "").trim());
}

type PaystackEnvelope<T> = { status: boolean; message: string; data: T; meta?: Record<string, unknown> };

export async function paystackRequest<T = any>(
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: Record<string, unknown>,
  opts: { timeoutMs?: number } = {},
): Promise<T> {
  const key = paystackSecretKey();
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000),
      cache: "no-store",
    });
  } catch (err) {
    throw new PaystackError(
      `Could not reach Paystack: ${err instanceof Error ? err.message : "network error"}`,
      502,
      "network_error",
    );
  }
  let json: PaystackEnvelope<T> | null = null;
  const text = await res.text();
  try {
    json = text ? (JSON.parse(text) as PaystackEnvelope<T>) : null;
  } catch {
    json = null;
  }
  if (!res.ok || !json || json.status === false) {
    const code = (json as any)?.code || (json as any)?.type || `http_${res.status}`;
    const message = json?.message || `Paystack request failed (HTTP ${res.status}).`;
    throw new PaystackError(message, res.status >= 500 ? 502 : 400, String(code), json ?? text.slice(0, 500));
  }
  return json.data;
}

/* --------------------------------------------------------------- transactions --- */
export type PaystackInitData = { authorization_url: string; access_code: string; reference: string };

export function initializeTransaction(payload: Record<string, unknown>): Promise<PaystackInitData> {
  return paystackRequest<PaystackInitData>("POST", "/transaction/initialize", payload);
}

export function verifyTransaction(reference: string): Promise<any> {
  return paystackRequest<any>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
}

export function chargeAuthorization(payload: Record<string, unknown>): Promise<any> {
  return paystackRequest<any>("POST", "/transaction/charge_authorization", payload);
}

/* ----------------------------------------------------------------- subaccounts --- */
export type PaystackSubaccount = {
  subaccount_code: string;
  business_name: string;
  bank_code?: number | string;
  settlement_bank?: string;
  account_number?: string;
  account_name?: string;
  percentage_charge?: number;
  is_verified?: boolean;
  active?: boolean;
  currency?: string;
  id?: number;
};

export function createSubaccount(payload: {
  business_name: string;
  bank_code: string;
  account_number: string;
  percentage_charge: number;
  description?: string;
  primary_contact_email?: string;
  primary_contact_name?: string;
  primary_contact_phone?: string;
  settlement_bank?: string;
}): Promise<PaystackSubaccount> {
  return paystackRequest<PaystackSubaccount>("POST", "/subaccount", payload);
}

export function updateSubaccount(code: string, payload: Record<string, unknown>): Promise<PaystackSubaccount> {
  return paystackRequest<PaystackSubaccount>("PUT", `/subaccount/${encodeURIComponent(code)}`, payload);
}

export function fetchSubaccount(code: string): Promise<PaystackSubaccount> {
  return paystackRequest<PaystackSubaccount>("GET", `/subaccount/${encodeURIComponent(code)}`);
}

/* ----------------------------------------------------------------------- banks --- */
export type PaystackBank = { id: number; name: string; slug: string; code: string; longcode?: string; country?: string; currency?: string; type?: string };

export function listBanks(currency = "GHS"): Promise<PaystackBank[]> {
  return paystackRequest<PaystackBank[]>("GET", `/bank?currency=${encodeURIComponent(currency)}&perPage=100`);
}

export function resolveAccount(accountNumber: string, bankCode: string): Promise<{ account_number: string; account_name: string; bank_id?: number }> {
  return paystackRequest("GET", `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`);
}

/* --------------------------------------------------------------------- refunds --- */
export function createRefund(payload: { transaction: string; amount?: number; merchant_note?: string; customer_note?: string }): Promise<any> {
  return paystackRequest<any>("POST", "/refund", payload);
}

export function fetchRefund(id: string | number): Promise<any> {
  return paystackRequest<any>("GET", `/refund/${encodeURIComponent(String(id))}`);
}

/* ------------------------------------------------------------------- webhooks --- */
/** Validate the `x-paystack-signature` header: HMAC-SHA512(rawBody, secret key). */
export function isValidWebhookSignature(rawBody: string, signature: string | null): boolean {
  const key = (process.env.PAYSTACK_SECRET_KEY || "").trim();
  if (!key || !signature) return false;
  const expected = hmacSha512Hex(key, rawBody);
  return timingSafeEqualStr(expected.toLowerCase(), signature.trim().toLowerCase());
}
