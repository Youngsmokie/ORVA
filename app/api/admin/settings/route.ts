import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { getSettings, saveSettings, getPaymentMode } from "@/lib/server/settings";
import { getSupabaseConfig, getRuntimeConfig, getDatabaseUrl } from "@/lib/server/runtime-config";
import { isEmail, str, int, GHANA_REGIONS } from "@/lib/shared";
import { REGION_DELIVERY_SURCHARGE_MINOR, DEFAULT_REGION_SURCHARGE_MINOR } from "@/lib/delivery";

export const dynamic = "force-dynamic";

/** GET /api/admin/settings — editable store settings + integration status (never exposes secrets). */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const settings = await getSettings(db);
  const pm = getPaymentMode();
  const sb = getSupabaseConfig(); const sbRt = getRuntimeConfig().supabase;
  return jsonOk({
    settings,
    integrations: {
      payments: { mode: pm.mode, paystackMode: pm.paystackMode, hasSecretKey: Boolean(pm.secretKey), hasPublicKey: Boolean(pm.publicKey), mockAllowed: pm.mockAllowed },
      supabase: { hasUrl: Boolean(sb.url), hasAnonKey: Boolean(sb.anonKey), hasServiceRoleKey: Boolean(sb.serviceRoleKey), hasDatabaseUrl: Boolean(getDatabaseUrl()), sdkReady: Boolean(sb.url && sb.anonKey && sb.serviceRoleKey), storageReady: Boolean(sb.url && sb.serviceRoleKey), configured: Boolean(sbRt?.url || process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL) },
      supabaseEnvKeys: Boolean((process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_JWKS_URL || "").trim()),
      ai: { configured: Boolean((process.env.AI_API_KEY || "").trim()), model: (process.env.AI_MODEL || "gpt-4o-mini").trim(), baseUrl: (process.env.AI_BASE_URL || "https://api.openai.com/v1").trim() },
      email: { configured: Boolean((process.env.RESEND_API_KEY || "").trim()), from: (process.env.EMAIL_FROM || "").trim() || "(not set)" },
      whatsapp: { configured: Boolean((process.env.WHATSAPP_ACCESS_TOKEN || "").trim() && (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim()) },
    },
  });
}, { csrf: false });

function optStr(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}
function checkEmailOrBlank(v: string, label: string): void {
  if (v && !isEmail(v)) throw new ApiError(400, `${label} must be a valid email address.`);
}
function checkLinkOrBlank(v: string, label: string): void {
  if (!v) return;
  if (!(v.startsWith("/") || v.startsWith("https://") || v.startsWith("http://") || v.startsWith("mailto:") || v.startsWith("tel:"))) throw new ApiError(400, `${label} must start with / or https://.`);
}
function nonNegInt(v: unknown, label: string, max: number): number {
  const n = int(v, NaN as any);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new ApiError(400, `${label} must be a whole number between 0 and ${max}.`);
  return n;
}
function numInRange(v: unknown, label: string, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new ApiError(400, `${label} must be between ${min} and ${max}.`);
  return Math.round(n * 100) / 100;
}

/** PUT /api/admin/settings { site?, commerce?, notifications? } — partial updates are merged and validated. */
export const PUT = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const current = await getSettings(await getDb());
  const body = await readJson(req);
  const patch: any = {};

  if (body.site && typeof body.site === "object") {
    const s = { ...current.site, ...body.site, social: { ...current.site.social, ...(body.site.social || {}) }, announcement: { ...current.site.announcement, ...(body.site.announcement || {}) } };
    const site = {
      siteName: optStr(s.siteName, 40) || "ORVA",
      tagline: optStr(s.tagline, 120),
      logoUrl: optStr(s.logoUrl, 500),
      contactEmail: optStr(s.contactEmail, 200).toLowerCase(),
      supportEmail: optStr(s.supportEmail, 200).toLowerCase(),
      supportPhone: optStr(s.supportPhone, 40),
      whatsappNumber: optStr(s.whatsappNumber, 40).replace(/[^\d+]/g, ""),
      addressLine: optStr(s.addressLine, 200),
      city: optStr(s.city, 80),
      country: optStr(s.country, 80),
      social: {
        instagram: optStr(s.social.instagram, 300),
        tiktok: optStr(s.social.tiktok, 300),
        x: optStr(s.social.x, 300),
        facebook: optStr(s.social.facebook, 300),
        snapchat: optStr(s.social.snapchat, 300),
      },
      announcement: { enabled: Boolean(s.announcement.enabled), text: optStr(s.announcement.text, 200), link: optStr(s.announcement.link, 300) },
      supportHours: optStr(s.supportHours, 120),
    };
    if (site.logoUrl && !(site.logoUrl.startsWith("/") || site.logoUrl.startsWith("https://"))) throw new ApiError(400, "Logo URL must be an uploaded image or https:// URL.");
    checkEmailOrBlank(site.contactEmail, "Contact email");
    checkEmailOrBlank(site.supportEmail, "Support email");
    checkLinkOrBlank(site.announcement.link, "Announcement link");
    for (const [k, v] of Object.entries(site.social)) {
      if (v && !/^(https:\/\/|@?[\w.\-]+$)/.test(v)) throw new ApiError(400, `Social handle for ${k} is not valid.`);
    }
    patch.site = site;
  }

  if (body.commerce && typeof body.commerce === "object") {
    const c = { ...current.commerce, ...body.commerce };
    const rawSurcharges =
      (body.commerce as any).regionDeliverySurcharges && typeof (body.commerce as any).regionDeliverySurcharges === "object"
        ? (body.commerce as any).regionDeliverySurcharges
        : current.commerce.regionDeliverySurcharges || {};
    const regionDeliverySurcharges: Record<string, number> = {};
    for (const region of GHANA_REGIONS) {
      const raw = rawSurcharges[region];
      const n = raw === undefined || raw === null || raw === "" ? (REGION_DELIVERY_SURCHARGE_MINOR[region] ?? DEFAULT_REGION_SURCHARGE_MINOR) : Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw new ApiError(400, `Delivery surcharge for ${region} must be between 0 and 100,000.`);
      regionDeliverySurcharges[region] = Math.round(n);
    }
    const commerce = {
      currency: "GHS",
      commissionRate: numInRange(c.commissionRate, "Commission rate", 0, 50),
      deliveryFeeMinor: nonNegInt(c.deliveryFeeMinor, "Delivery fee", 10_000_000),
      freeDeliveryThresholdMinor: nonNegInt(c.freeDeliveryThresholdMinor, "Free delivery threshold", 1_000_000_000),
      taxRatePercent: numInRange(c.taxRatePercent, "Tax rate", 0, 50),
      lowStockThreshold: nonNegInt(c.lowStockThreshold, "Low-stock threshold", 100_000),
      deliveryEstimate: optStr(c.deliveryEstimate, 120) || "2–5 business days",
      pickupEnabled: Boolean(c.pickupEnabled),
      returnWindowDays: nonNegInt(c.returnWindowDays, "Return window", 365),
      standardDeliveryNote: optStr(c.standardDeliveryNote, 600),
      regionDeliverySurcharges,
      feeBearer: c.feeBearer === "proportional" ? ("proportional" as const) : ("orva" as const),
      settlementMode: c.settlementMode === "auto" ? ("auto" as const) : ("manual" as const),
    };
    if (body.commerce.feeBearer !== undefined && !["orva", "proportional"].includes(String(body.commerce.feeBearer))) throw new ApiError(400, "Fee bearer must be 'orva' or 'proportional'.");
    if (body.commerce.settlementMode !== undefined && !["manual", "auto"].includes(String(body.commerce.settlementMode))) throw new ApiError(400, "Settlement mode must be 'manual' or 'auto'.");
    patch.commerce = commerce;
  }

  if (body.notifications && typeof body.notifications === "object") {
    const n = { ...current.notifications, ...body.notifications };
    patch.notifications = {
      emailEnabled: Boolean(n.emailEnabled),
      whatsappEnabled: Boolean(n.whatsappEnabled),
      adminNewOrder: Boolean(n.adminNewOrder),
      adminNewVendor: Boolean(n.adminNewVendor),
      vendorNewOrder: Boolean(n.vendorNewOrder),
      customerOrderUpdates: Boolean(n.customerOrderUpdates),
      customerPayment: Boolean(n.customerPayment),
      supportMessages: Boolean(n.supportMessages),
    };
  }
  if (Object.keys(patch).length === 0) throw new ApiError(400, "Nothing to update.");

  const db = await getDb();
  const saved = await saveSettings(db, patch);
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "settings.updated", entityType: "settings", metadata: { sections: Object.keys(patch), ...(patch.commerce ? { commissionRate: patch.commerce.commissionRate } : {}) } });
  return jsonOk({ settings: saved, message: "Settings saved." });
});

void str;
