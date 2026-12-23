/* Delivery fee and delivery-estimate helpers — safe for client and server use. */

/**
 * Regional delivery surcharge (minor units) added on top of the standard delivery fee
 * for shoppers outside Greater Accra. Configurable through commerce settings
 * (`regionDeliverySurcharges`); these are only the fallback defaults.
 */
export const REGION_DELIVERY_SURCHARGE_MINOR: Record<string, number> = {
  "Greater Accra": 0,
  Ashanti: 1000,
  Central: 1000,
  Eastern: 1000,
  Western: 1500,
  Volta: 1500,
  Bono: 2000,
  "Bono East": 2000,
  Ahafo: 2000,
  Oti: 2000,
  "Western North": 2000,
  Northern: 2500,
  "North East": 2500,
  Savannah: 2500,
  "Upper East": 3000,
  "Upper West": 3000,
};

/** Default surcharge applied to a region that has no explicit entry. */
export const DEFAULT_REGION_SURCHARGE_MINOR = 1500;

export function regionSurchargeMap(overrides?: Record<string, number> | null): Record<string, number> {
  return { ...REGION_DELIVERY_SURCHARGE_MINOR, ...(overrides || {}) };
}

/** Surcharge for a delivery region; 0 when no region is chosen yet. */
export function regionDeliverySurchargeMinor(region?: string | null, overrides?: Record<string, number> | null): number {
  const key = String(region || "").trim().toLowerCase();
  if (!key) return 0;
  for (const [name, amount] of Object.entries(regionSurchargeMap(overrides))) {
    if (name.toLowerCase() === key) return Math.max(0, Math.round(Number(amount) || 0));
  }
  return DEFAULT_REGION_SURCHARGE_MINOR;
}

export type DeliveryEstimate = {
  minDays: number;
  maxDays: number;
  earliest: Date;
  latest: Date;
  /** "Mon, 29 Dec – Wed, 31 Dec" (or a single day when min = max). */
  label: string;
};

/** Parse numbers out of a delivery estimate string such as "2–5 business days". */
export function parseDeliveryEstimate(estimate?: string | null): { minDays: number; maxDays: number } {
  const text = String(estimate || "");
  const nums = (text.match(/\d+/g) || [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 60);
  if (nums.length >= 2) {
    const a = Math.min(nums[0], nums[1]);
    const b = Math.max(nums[0], nums[1]);
    return { minDays: a, maxDays: b };
  }
  if (nums.length === 1) return { minDays: nums[0], maxDays: nums[0] };
  return { minDays: 2, maxDays: 5 };
}

/** Add business days (skipping Saturdays and Sundays). */
export function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from.getTime());
  let left = Math.max(0, Math.trunc(days));
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay();
    if (wd !== 0 && wd !== 6) left -= 1;
  }
  return d;
}

/** Human delivery window derived from the admin-configured estimate. */
export function deliveryEstimate(estimate?: string | null, from: Date = new Date()): DeliveryEstimate {
  const { minDays, maxDays } = parseDeliveryEstimate(estimate);
  const earliest = addBusinessDays(from, minDays);
  const latest = addBusinessDays(from, maxDays);
  const fmt = (d: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(d);
  return {
    minDays,
    maxDays,
    earliest,
    latest,
    label: earliest.getTime() === latest.getTime() ? fmt(earliest) : `${fmt(earliest)} – ${fmt(latest)}`,
  };
}

/** Estimated delivery window between two ISO timestamps (used for paid orders). */
export function deliveryWindowFrom(paidAt: string | Date | null | undefined, estimate?: string | null): string {
  if (!paidAt) return "";
  const d = typeof paidAt === "string" ? new Date(paidAt) : paidAt;
  if (Number.isNaN(d.getTime())) return "";
  return deliveryEstimate(estimate, d).label;
}
