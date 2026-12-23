/* Shared constants, types, defaults and formatting helpers (safe for client & server). */

import { REGION_DELIVERY_SURCHARGE_MINOR } from "./delivery";

export const CURRENCY = "GHS";
export const CURRENCY_SYMBOL = "GH₵";

/** A single product specification row (e.g. "Battery" → "5000 mAh"). */
export type ProductSpec = { label: string; value: string };

export type SiteSettings = {
  siteName: string;
  tagline: string;
  logoUrl: string;
  contactEmail: string;
  supportEmail: string;
  supportPhone: string;
  whatsappNumber: string;
  addressLine: string;
  city: string;
  country: string;
  social: { instagram: string; tiktok: string; x: string; facebook: string; snapchat: string };
  announcement: { enabled: boolean; text: string; link: string };
  supportHours: string;
};

export type CommerceSettings = {
  currency: string;
  commissionRate: number;
  deliveryFeeMinor: number;
  freeDeliveryThresholdMinor: number;
  taxRatePercent: number;
  lowStockThreshold: number;
  deliveryEstimate: string;
  pickupEnabled: boolean;
  returnWindowDays: number;
  standardDeliveryNote: string;
  /** Extra delivery charge (minor units) by Ghana region, on top of the standard fee. */
  regionDeliverySurcharges: Record<string, number>;
  /** Who bears Paystack transaction fees on split payments: ORVA's share ("account") or pro-rata across shares. */
  feeBearer: "orva" | "proportional";
  /** Vendor settlement approvals: every settlement needs admin approval ("manual"), or requests auto-approve ("auto"). */
  settlementMode: "manual" | "auto";
};

export type NotificationSettings = {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  adminNewOrder: boolean;
  adminNewVendor: boolean;
  vendorNewOrder: boolean;
  customerOrderUpdates: boolean;
  customerPayment: boolean;
  supportMessages: boolean;
};

export type PublicSettings = {
  site: SiteSettings;
  commerce: CommerceSettings;
  notifications: NotificationSettings;
  paymentMode: "paystack" | "mock";
  paystackMode: "live" | "test" | "mock" | "unconfigured";
};

export const DEFAULT_SITE: SiteSettings = {
  siteName: "ORVA",
  tagline: "More to Discover.",
  logoUrl: "",
  contactEmail: "",
  supportEmail: "",
  supportPhone: "",
  whatsappNumber: "",
  addressLine: "",
  city: "",
  country: "Ghana",
  social: { instagram: "", tiktok: "", x: "", facebook: "", snapchat: "" },
  announcement: { enabled: true, text: "Complimentary delivery on orders over GH₵500 — more to discover.", link: "/shop" },
  supportHours: "",
};

export const DEFAULT_COMMERCE: CommerceSettings = {
  currency: CURRENCY,
  commissionRate: 12,
  deliveryFeeMinor: 2500,
  freeDeliveryThresholdMinor: 50000,
  taxRatePercent: 0,
  lowStockThreshold: 5,
  deliveryEstimate: "2–5 business days",
  pickupEnabled: false,
  returnWindowDays: 7,
  standardDeliveryNote: "Orders are carefully packed and dispatched within 24 hours of payment confirmation. Delivery timelines are confirmed by our team.",
  regionDeliverySurcharges: { ...REGION_DELIVERY_SURCHARGE_MINOR },
  feeBearer: "orva",
  settlementMode: "manual",
};

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  emailEnabled: true,
  whatsappEnabled: false,
  adminNewOrder: true,
  adminNewVendor: true,
  vendorNewOrder: true,
  customerOrderUpdates: true,
  customerPayment: true,
  supportMessages: true,
};

/* ------------------------------------------------------------- formatting --- */
export function formatMoney(minor: number, opts: { compact?: boolean; currency?: string } = {}): string {
  const value = (Number(minor) || 0) / 100;
  const currency = opts.currency || CURRENCY;
  try {
    const formatted = new Intl.NumberFormat("en-GH", {
      style: "currency",
      currency,
      minimumFractionDigits: opts.compact && Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(value);
    return formatted.replace(/\u00a0/g, " ");
  } catch {
    return `${CURRENCY_SYMBOL}${value.toFixed(2)}`;
  }
}

export function formatDate(value: string | Date | null | undefined, opts: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", ...opts }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(d);
}

export function slugify(input: string): string {
  const s = String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return s || "item";
}

export function discountPercent(priceMinor: number, compareAtMinor?: number | null): number {
  if (!compareAtMinor || compareAtMinor <= priceMinor || compareAtMinor <= 0) return 0;
  return Math.round(((compareAtMinor - priceMinor) / compareAtMinor) * 100);
}

export function passwordProblem(password: string): string | null {
  if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters long.";
  if (password.length > 200) return "Password is too long.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return "Password must include at least one letter and one number.";
  return null;
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
}

export function str(value: unknown, max = 5000): string {
  return String(value ?? "").trim().slice(0, max);
}

export function int(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function toMinor(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

export function fromMinor(minor: number): number {
  return Math.round(Number(minor) || 0) / 100;
}

export function toIso(value: unknown): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* ---------------------------------------------------------------- labels --- */
export const ORDER_STATUS_LABEL: Record<string, string> = {
  pending_payment: "Awaiting payment",
  payment_failed: "Payment failed",
  paid: "Paid",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
  refunded: "Refunded",
  partially_refunded: "Partially refunded",
};

export const FULFILMENT_STATUS_LABEL: Record<string, string> = {
  pending: "New / pending",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  success: "Successful",
  failed: "Failed",
  abandoned: "Abandoned",
  reversed: "Reversed",
};

export const VENDOR_STATUS_LABEL: Record<string, string> = {
  pending: "Pending review",
  more_info: "More information requested",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

export const ADMIN_ROLES = ["super_admin", "admin", "support"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super admin",
  admin: "Administrator",
  support: "Support staff",
};

export const BUSINESS_CATEGORIES = [
  "Home & Living",
  "Electronics",
  "Gifts & Stationery",
  "Beauty & Lifestyle",
  "Fashion & Accessories",
  "Food & Beverage",
  "Other",
];

export const GHANA_REGIONS = [
  "Greater Accra",
  "Ashanti",
  "Western",
  "Central",
  "Eastern",
  "Volta",
  "Northern",
  "Upper East",
  "Upper West",
  "Bono",
  "Bono East",
  "Ahafo",
  "Savannah",
  "North East",
  "Oti",
  "Western North",
];

/** Normalise a configured WhatsApp number to wa.me digits. Local Ghana numbers (0XXXXXXXXX) become 233XXXXXXXXX. */
export function whatsappDigits(value: string): string {
  let digits = String(value || "").replace(/\D/g, "");
  if (/^0\d{9}$/.test(digits)) digits = `233${digits.slice(1)}`;
  return digits;
}

/** Build a wa.me link for the configured WhatsApp number, optionally pre-filling a message. */
export function whatsappHref(value: string, text?: string): string {
  const digits = whatsappDigits(value);
  if (!digits) return "";
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

/** Human-readable WhatsApp number for display (e.g. +233240000000). */
export function whatsappDisplay(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const digits = whatsappDigits(raw);
  return digits ? `+${digits}` : raw;
}

export function badgeTone(status: string): string {
  switch (status) {
    case "paid":
    case "success":
    case "approved":
    case "delivered":
    case "completed":
    case "published":
    case "active":
    case "processed":
    case "resolved":
      return "ok";
    case "pending":
    case "pending_payment":
    case "pending_review":
    case "more_info":
    case "processing":
    case "open":
    case "shipped":
    case "simulated":
      return "warn";
    case "failed":
    case "rejected":
    case "cancelled":
    case "suspended":
    case "payment_failed":
    case "hidden":
      return "bad";
    case "refunded":
    case "partially_refunded":
    case "reversed":
    case "abandoned":
      return "muted";
    default:
      return "info";
  }
}

export function truncate(text: string, n = 120): string {
  const s = String(text || "");
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
