"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { SiteSettings, CommerceSettings, NotificationSettings } from "@/lib/shared";
import { GHANA_REGIONS } from "@/lib/shared";
import { REGION_DELIVERY_SURCHARGE_MINOR, DEFAULT_REGION_SURCHARGE_MINOR } from "@/lib/delivery";
import { useToast } from "@/components/Providers";

type Settings = { site: SiteSettings; commerce: CommerceSettings; notifications: NotificationSettings };
type Integrations = {
  payments: { mode: string; paystackMode: string; hasSecretKey: boolean; hasPublicKey: boolean; mockAllowed: boolean };
  supabase: { hasUrl: boolean; hasAnonKey: boolean; hasServiceRoleKey: boolean; hasDatabaseUrl: boolean; sdkReady: boolean; storageReady: boolean; configured: boolean };
  ai: { configured: boolean; model: string; baseUrl: string };
  email: { configured: boolean; from: string };
  whatsapp: { configured: boolean };
};
type Payload = { settings: Settings; integrations: Integrations };

const moneyStr = (minor: number) => String(Math.round((Number(minor) || 0)) / 100);
const SOCIAL_FIELDS: { k: keyof SiteSettings["social"]; label: string; hint: string }[] = [
  { k: "instagram", label: "Instagram", hint: "@handle or https://instagram.com/…" },
  { k: "tiktok", label: "TikTok", hint: "@handle or https://tiktok.com/@…" },
  { k: "x", label: "X (Twitter)", hint: "@handle or https://x.com/…" },
  { k: "facebook", label: "Facebook", hint: "https://facebook.com/…" },
  { k: "snapchat", label: "Snapchat", hint: "@handle or https://snapchat.com/add/…" },
];

const NOTIFY_FIELDS: { k: keyof NotificationSettings; label: string; help: string }[] = [
  { k: "emailEnabled", label: "Email notifications", help: "Master switch — requires RESEND_API_KEY and a verified sender on the server." },
  { k: "whatsappEnabled", label: "WhatsApp notifications", help: "Master switch — requires WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the server." },
  { k: "adminNewOrder", label: "New orders → admins", help: "Alert the admin team (in-app + enabled channels) when an order is paid." },
  { k: "adminNewVendor", label: "New vendor applications → admins", help: "Alert admins when a vendor submits an application." },
  { k: "vendorNewOrder", label: "New orders → vendors", help: "Tell each vendor when their items are ordered and paid." },
  { k: "customerOrderUpdates", label: "Order status updates → customers", help: "Email/message customers when their order moves to processing, shipped, delivered, etc." },
  { k: "customerPayment", label: "Payment receipts → customers", help: "Send a receipt when a payment is confirmed." },
  { k: "supportMessages", label: "Support replies → customers", help: "Notify customers when a support agent replies." },
];

export default function AdminSettingsPage() {
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [site, setSite] = useState<SiteSettings | null>(null);
  const [commerce, setCommerce] = useState<{ commissionRate: string; deliveryFee: string; freeDelivery: string; taxRatePercent: string; lowStockThreshold: string; deliveryEstimate: string; pickupEnabled: boolean; returnWindowDays: string; standardDeliveryNote: string; regionSurcharges: Record<string, string>; feeBearer: "orva" | "proportional"; settlementMode: "manual" | "auto" } | null>(null);
  const [notif, setNotif] = useState<NotificationSettings | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const hydrate = useCallback((s: Settings) => {
    setSite(JSON.parse(JSON.stringify(s.site)));
    setCommerce({
      commissionRate: String(s.commerce.commissionRate),
      deliveryFee: moneyStr(s.commerce.deliveryFeeMinor),
      freeDelivery: moneyStr(s.commerce.freeDeliveryThresholdMinor),
      taxRatePercent: String(s.commerce.taxRatePercent),
      lowStockThreshold: String(s.commerce.lowStockThreshold),
      deliveryEstimate: s.commerce.deliveryEstimate,
      pickupEnabled: Boolean(s.commerce.pickupEnabled),
      returnWindowDays: String(s.commerce.returnWindowDays),
      standardDeliveryNote: s.commerce.standardDeliveryNote,
      regionSurcharges: Object.fromEntries(
        GHANA_REGIONS.map((r) => [r, moneyStr(s.commerce.regionDeliverySurcharges?.[r] ?? REGION_DELIVERY_SURCHARGE_MINOR[r] ?? DEFAULT_REGION_SURCHARGE_MINOR)]),
      ),
      feeBearer: s.commerce.feeBearer === "proportional" ? "proportional" : "orva",
      settlementMode: s.commerce.settlementMode === "auto" ? "auto" : "manual",
    });
    setNotif({ ...s.notifications });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<Payload>("/api/admin/settings");
      setData(res);
      hydrate(res.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load settings.");
    } finally {
      setLoading(false);
    }
  }, [hydrate]);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setCanEdit(r.admin ? ["super_admin", "admin"].includes(r.admin.role) : false))
      .catch(() => setCanEdit(false));
  }, [load]);

  async function saveSection(section: "site" | "commerce" | "notifications") {
    if (!site || !commerce || !notif) return;
    let json: any;
    if (section === "site") {
      json = { site };
    } else if (section === "commerce") {
      const fee = Number(commerce.deliveryFee);
      const free = Number(commerce.freeDelivery);
      const commission = Number(commerce.commissionRate);
      const tax = Number(commerce.taxRatePercent);
      const low = Number(commerce.lowStockThreshold);
      const ret = Number(commerce.returnWindowDays);
      const surchargeValues = GHANA_REGIONS.map((r) => Number(commerce.regionSurcharges?.[r] ?? 0));
      if (![fee, free, commission, tax, low, ret, ...surchargeValues].every((n) => Number.isFinite(n) && n >= 0)) {
        toast("Check the numeric fields — all values must be zero or positive numbers.", "error");
        return;
      }
      json = {
        commerce: {
          commissionRate: commission,
          deliveryFeeMinor: Math.round(fee * 100),
          freeDeliveryThresholdMinor: Math.round(free * 100),
          taxRatePercent: tax,
          lowStockThreshold: Math.round(low),
          deliveryEstimate: commerce.deliveryEstimate,
          pickupEnabled: commerce.pickupEnabled,
          returnWindowDays: Math.round(ret),
          standardDeliveryNote: commerce.standardDeliveryNote,
          regionDeliverySurcharges: Object.fromEntries(GHANA_REGIONS.map((r) => [r, Math.round(Number(commerce.regionSurcharges?.[r] ?? 0) * 100)])),
          feeBearer: commerce.feeBearer,
          settlementMode: commerce.settlementMode,
        },
      };
    } else {
      json = { notifications: notif };
    }
    setSaving(section);
    try {
      const res = await api<{ settings: Settings; message?: string }>("/api/admin/settings", { method: "PUT", json });
      setData((d) => (d ? { ...d, settings: res.settings } : d));
      hydrate(res.settings);
      toast(res.message || "Settings saved.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save settings.", "error");
    } finally {
      setSaving(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="loading-block">
        <span className="spinner" /> Loading settings…
      </div>
    );
  }
  if (error || !data || !site || !commerce || !notif) {
    return (
      <div className="error-block">
        {error || "Settings could not be loaded."}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }

  const ro = !canEdit;
  const ints = data.integrations;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Configuration</span>
          <h1 className="serif">Marketplace settings.</h1>
          <p className="muted small">
            Store identity, commission and delivery rules, and notification preferences. Changes take effect immediately across the storefront, vendor portal and checkout.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Reload"}
        </button>
      </div>

      {ro ? (
        <div className="notice warn mb-2 small">
          <strong>Read-only view.</strong> Your role can review settings but only administrators and super admins can change them.
        </div>
      ) : null}

      <section className="panel card-pad mb-3">
        <div className="panel-head">
          <div>
            <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
              Integration status
            </h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              Read-only summary of what is configured on the server. Secrets are never displayed here.
            </p>
          </div>
          <Link href="/admin/integrations/supabase" className="btn btn-outline btn-sm">
            Supabase integration →
          </Link>
        </div>
        <div className="grid-4 mt-2">
          <div className="summary-card" style={{ padding: 14 }}>
            <span className="eyebrow no-line tiny">Payments</span>
            <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
              <span className={`check-dot ${ints.payments.mode === "paystack" ? "ok" : "warn"}`} />
              <strong className="small">{ints.payments.mode === "paystack" ? `Paystack (${ints.payments.paystackMode})` : "Mock gateway"}</strong>
            </div>
            <p className="muted tiny" style={{ margin: "6px 0 0" }}>
              Secret key: {ints.payments.hasSecretKey ? "set" : "not set"} · Public key: {ints.payments.hasPublicKey ? "set" : "not set"}
              {ints.payments.mode !== "paystack" ? ` · Mock ${ints.payments.mockAllowed ? "allowed" : "disabled"}` : ""}
            </p>
          </div>
          <div className="summary-card" style={{ padding: 14 }}>
            <span className="eyebrow no-line tiny">Supabase</span>
            <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
              <span className={`check-dot ${ints.supabase.storageReady && ints.supabase.sdkReady ? "ok" : ints.supabase.configured ? "warn" : "bad"}`} />
              <strong className="small">{ints.supabase.sdkReady && ints.supabase.hasDatabaseUrl ? "Fully configured" : ints.supabase.configured ? "Partially configured" : "Not configured"}</strong>
            </div>
            <p className="muted tiny" style={{ margin: "6px 0 0" }}>
              URL {ints.supabase.hasUrl ? "✓" : "—"} · anon key {ints.supabase.hasAnonKey ? "✓" : "—"} · service key {ints.supabase.hasServiceRoleKey ? "✓" : "—"} · DB URL {ints.supabase.hasDatabaseUrl ? "✓" : "—"}
            </p>
          </div>
          <div className="summary-card" style={{ padding: 14 }}>
            <span className="eyebrow no-line tiny">AI assistant</span>
            <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
              <span className={`check-dot ${ints.ai.configured ? "ok" : "warn"}`} />
              <strong className="small">{ints.ai.configured ? "Connected" : "Fallback mode"}</strong>
            </div>
            <p className="muted tiny" style={{ margin: "6px 0 0", wordBreak: "break-word" }}>
              {ints.ai.configured ? `Model ${ints.ai.model}` : "No AI_API_KEY — the assistant uses built-in FAQ/order lookup replies and can hand over to a human."}
            </p>
          </div>
          <div className="summary-card" style={{ padding: 14 }}>
            <span className="eyebrow no-line tiny">Email &amp; WhatsApp</span>
            <div className="flex items-center gap-2" style={{ marginTop: 6 }}>
              <span className={`check-dot ${ints.email.configured ? "ok" : "warn"}`} />
              <strong className="small">Email {ints.email.configured ? "ready" : "off"}</strong>
            </div>
            <p className="muted tiny" style={{ margin: "6px 0 0", wordBreak: "break-word" }}>
              From: {ints.email.from} · WhatsApp: {ints.whatsapp.configured ? "ready" : "off"}
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ site */}
      <section className="panel card-pad mb-3">
        <div className="panel-head">
          <div>
            <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
              Store identity &amp; contact
            </h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              Contact and legal details are intentionally blank until you configure them. Nothing is invented on your behalf — leave a field blank and it will not be shown as fact on the storefront or policy pages.
            </p>
          </div>
        </div>
        <div className="form-section mt-2">
          <h3 className="small" style={{ margin: "0 0 10px" }}>Brand</h3>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="s-name">Store name</label>
              <input id="s-name" className="input" value={site.siteName} disabled={ro} maxLength={40} onChange={(e) => setSite({ ...site, siteName: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-tag">Tagline</label>
              <input id="s-tag" className="input" value={site.tagline} disabled={ro} maxLength={120} onChange={(e) => setSite({ ...site, tagline: e.target.value })} />
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="s-logo">Logo URL</label>
              <input id="s-logo" className="input" value={site.logoUrl} disabled={ro} maxLength={500} placeholder="Leave blank for the ORVA wordmark, or paste an uploaded /uploads/… or https:// URL" onChange={(e) => setSite({ ...site, logoUrl: e.target.value })} />
              <span className="hint">Leave blank to use the text wordmark. Must start with / or https://.</span>
            </div>
          </div>
        </div>

        <div className="form-section mt-2">
          <h3 className="small" style={{ margin: "0 0 10px" }}>Contact details (published on contact &amp; policy pages)</h3>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="s-cemail">Public contact email</label>
              <input id="s-cemail" className="input" type="email" value={site.contactEmail} disabled={ro} placeholder="Not set" onChange={(e) => setSite({ ...site, contactEmail: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-semail">Support email</label>
              <input id="s-semail" className="input" type="email" value={site.supportEmail} disabled={ro} placeholder="Not set" onChange={(e) => setSite({ ...site, supportEmail: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-phone">Support phone</label>
              <input id="s-phone" className="input" value={site.supportPhone} disabled={ro} placeholder="Not set" onChange={(e) => setSite({ ...site, supportPhone: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-wa">WhatsApp number</label>
              <input id="s-wa" className="input" value={site.whatsappNumber} disabled={ro} placeholder="e.g. 024 000 0000 or 233240000000" onChange={(e) => setSite({ ...site, whatsappNumber: e.target.value })} />
              <span className="hint">Shown as a WhatsApp button across the storefront (floating button, footer, support and contact pages). Ghana numbers starting with 0 are converted to +233 automatically. Leave blank to hide it.</span>
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="s-addr">Address line</label>
              <input id="s-addr" className="input" value={site.addressLine} disabled={ro} placeholder="Street / building — not set" onChange={(e) => setSite({ ...site, addressLine: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-city">City</label>
              <input id="s-city" className="input" value={site.city} disabled={ro} placeholder="Not set" onChange={(e) => setSite({ ...site, city: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-country">Country</label>
              <input id="s-country" className="input" value={site.country} disabled={ro} onChange={(e) => setSite({ ...site, country: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="s-hours">Support hours</label>
              <input id="s-hours" className="input" value={site.supportHours} disabled={ro} placeholder="e.g. Mon–Fri, 9am–5pm GMT" onChange={(e) => setSite({ ...site, supportHours: e.target.value })} />
            </div>
          </div>
        </div>

        <div className="form-section mt-2">
          <h3 className="small" style={{ margin: "0 0 10px" }}>Social profiles</h3>
          <div className="form-grid">
            {SOCIAL_FIELDS.map((f) => (
              <div className="field" key={f.k}>
                <label htmlFor={`soc-${f.k}`}>{f.label}</label>
                <input id={`soc-${f.k}`} className="input" value={site.social[f.k]} disabled={ro} placeholder={f.hint} onChange={(e) => setSite({ ...site, social: { ...site.social, [f.k]: e.target.value } })} />
              </div>
            ))}
          </div>
          <span className="hint">Blank fields are hidden from the footer and brand strip. Handles (@name) link to the matching platform profile.</span>
        </div>

        <div className="form-section mt-2">
          <h3 className="small" style={{ margin: "0 0 10px" }}>Announcement bar</h3>
          <div className="form-grid">
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
                <input type="checkbox" checked={site.announcement.enabled} disabled={ro} onChange={(e) => setSite({ ...site, announcement: { ...site.announcement, enabled: e.target.checked } })} />
                Show the announcement bar on the storefront
              </label>
            </div>
            <div className="field" style={{ gridColumn: "1 / -1" }}>
              <label htmlFor="s-ann">Announcement text</label>
              <input id="s-ann" className="input" value={site.announcement.text} disabled={ro} maxLength={200} onChange={(e) => setSite({ ...site, announcement: { ...site.announcement, text: e.target.value } })} />
            </div>
            <div className="field">
              <label htmlFor="s-annlink">Link (optional)</label>
              <input id="s-annlink" className="input" value={site.announcement.link} disabled={ro} maxLength={300} placeholder="/shop or https://…" onChange={(e) => setSite({ ...site, announcement: { ...site.announcement, link: e.target.value } })} />
              <span className="hint">Internal path starting with / or an https:// URL.</span>
            </div>
          </div>
        </div>

        {!ro ? (
          <div className="flex justify-end" style={{ marginTop: 16 }}>
            <button type="button" className="btn" onClick={() => saveSection("site")} disabled={saving !== null}>
              {saving === "site" ? "Saving…" : "Save store identity"}
            </button>
          </div>
        ) : null}
      </section>

      {/* -------------------------------------------------------- commerce */}
      <section className="panel card-pad mb-3">
        <div className="panel-head">
          <div>
            <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
              Commission, delivery &amp; tax
            </h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              The marketplace commission is applied per vendor line at checkout and stored on each order — it is never hardcoded. Existing orders keep the rate they were placed with.
            </p>
          </div>
        </div>
        <div className="form-grid mt-2">
          <div className="field">
            <label htmlFor="c-comm">Default commission rate (%)</label>
            <input id="c-comm" className="input" inputMode="decimal" value={commerce.commissionRate} disabled={ro} onChange={(e) => setCommerce({ ...commerce, commissionRate: e.target.value })} />
            <span className="hint">0–50%. A vendor can have an individual override set from their vendor page.</span>
          </div>
          <div className="field">
            <label htmlFor="c-curr">Currency</label>
            <input id="c-curr" className="input" value="GHS — Ghanaian Cedi (fixed)" disabled readOnly />
            <span className="hint">Amounts are charged in Ghanaian Cedis via Paystack.</span>
          </div>
          <div className="field">
            <label htmlFor="c-fee">Standard delivery fee (GH₵)</label>
            <input id="c-fee" className="input" inputMode="decimal" value={commerce.deliveryFee} disabled={ro} onChange={(e) => setCommerce({ ...commerce, deliveryFee: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="c-free">Free delivery over (GH₵)</label>
            <input id="c-free" className="input" inputMode="decimal" value={commerce.freeDelivery} disabled={ro} onChange={(e) => setCommerce({ ...commerce, freeDelivery: e.target.value })} />
            <span className="hint">Set to 0 to never offer free standard delivery automatically.</span>
          </div>
          <div className="field">
            <label htmlFor="c-tax">Tax / VAT rate (%)</label>
            <input id="c-tax" className="input" inputMode="decimal" value={commerce.taxRatePercent} disabled={ro} onChange={(e) => setCommerce({ ...commerce, taxRatePercent: e.target.value })} />
            <span className="hint">0–50%. Applied to the goods subtotal only.</span>
          </div>
          <div className="field">
            <label htmlFor="c-low">Low-stock threshold</label>
            <input id="c-low" className="input" inputMode="numeric" value={commerce.lowStockThreshold} disabled={ro} onChange={(e) => setCommerce({ ...commerce, lowStockThreshold: e.target.value })} />
            <span className="hint">Default alert level for new products (units remaining).</span>
          </div>
          <div className="field">
            <label htmlFor="c-est">Delivery estimate</label>
            <input id="c-est" className="input" value={commerce.deliveryEstimate} disabled={ro} maxLength={120} onChange={(e) => setCommerce({ ...commerce, deliveryEstimate: e.target.value })} />
            <span className="hint">Shown on product pages and at checkout, e.g. “2–5 business days”.</span>
          </div>
          <div className="field">
            <label htmlFor="c-ret">Return window (days)</label>
            <input id="c-ret" className="input" inputMode="numeric" value={commerce.returnWindowDays} disabled={ro} onChange={(e) => setCommerce({ ...commerce, returnWindowDays: e.target.value })} />
            <span className="hint">Used in the returns policy and shown to customers.</span>
          </div>
          <div className="field">
            <label htmlFor="c-fee-bearer">Who bears Paystack transaction fees</label>
            <select id="c-fee-bearer" className="select" value={commerce.feeBearer} disabled={ro} onChange={(e) => setCommerce({ ...commerce, feeBearer: e.target.value as "orva" | "proportional" })}>
              <option value="orva">ORVA bears the fee (vendor receives their full share)</option>
              <option value="proportional">Proportional — shared across ORVA and vendors</option>
            </select>
            <span className="hint">Sent as Paystack&apos;s split bearer_type (account = ORVA only, all-proportional = shared). New payments only.</span>
          </div>
          <div className="field">
            <label htmlFor="c-settle-mode">Vendor settlement approvals</label>
            <select id="c-settle-mode" className="select" value={commerce.settlementMode} disabled={ro} onChange={(e) => setCommerce({ ...commerce, settlementMode: e.target.value as "manual" | "auto" })}>
              <option value="manual">Admin approval required before payout (recommended)</option>
              <option value="auto">Auto-approve settlement requests (ORVA still transfers and records payout)</option>
            </select>
            <span className="hint">Controls vendor-initiated settlement requests in the settlement ledger. No automated bank transfer is triggered by either option.</span>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={commerce.pickupEnabled} disabled={ro} onChange={(e) => setCommerce({ ...commerce, pickupEnabled: e.target.checked })} />
              Offer local pickup at checkout
            </label>
            <span className="hint">Pickup means no delivery fee is charged for orders where the buyer chooses pickup.</span>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="c-note">Standard delivery note</label>
            <textarea id="c-note" className="input" rows={3} value={commerce.standardDeliveryNote} disabled={ro} maxLength={600} onChange={(e) => setCommerce({ ...commerce, standardDeliveryNote: e.target.value })} />
            <span className="hint">Displayed on product pages, cart and policies as delivery guidance.</span>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <details>
              <summary style={{ cursor: "pointer" }}>
                <strong>Regional delivery surcharges (GH₵)</strong>{" "}
                <span className="muted small">— added on top of the standard fee outside Greater Accra at checkout</span>
              </summary>
              <p className="muted small" style={{ marginTop: 8 }}>
                Set to 0 for no surcharge in a region. These amounts are added to the standard delivery fee at checkout and shown on product pages. The free-delivery threshold waives the standard fee only.
              </p>
              <div className="form-grid mt-2">
                {GHANA_REGIONS.map((r) => (
                  <div className="field" key={r}>
                    <label htmlFor={`c-reg-${r.replace(/\s+/g, "-").toLowerCase()}`}>{r}</label>
                    <input
                      id={`c-reg-${r.replace(/\s+/g, "-").toLowerCase()}`}
                      className="input"
                      inputMode="decimal"
                      disabled={ro}
                      value={commerce.regionSurcharges?.[r] ?? "0"}
                      onChange={(e) => setCommerce({ ...commerce, regionSurcharges: { ...commerce.regionSurcharges, [r]: e.target.value } })}
                    />
                  </div>
                ))}
              </div>
            </details>
          </div>
        </div>
        {!ro ? (
          <div className="flex justify-end" style={{ marginTop: 16 }}>
            <button type="button" className="btn" onClick={() => saveSection("commerce")} disabled={saving !== null}>
              {saving === "commerce" ? "Saving…" : "Save commerce settings"}
            </button>
          </div>
        ) : null}
      </section>

      {/* ----------------------------------------------------- notifications */}
      <section className="panel card-pad mb-3">
        <div className="panel-head">
          <div>
            <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
              Notifications
            </h2>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              Choose which events trigger notifications. In-app notifications are always recorded; email and WhatsApp delivery depend on the server configuration shown above.
            </p>
          </div>
        </div>
        <div className="mt-2" style={{ display: "grid", gap: 10 }}>
          {NOTIFY_FIELDS.map((f, i) => (
            <label key={f.k} className="flex items-start gap-2" style={{ cursor: ro ? "default" : "pointer", paddingTop: i === 0 || f.k === "adminNewOrder" || f.k === "customerOrderUpdates" ? 4 : 0 }}>
              <input
                type="checkbox"
                checked={Boolean(notif[f.k])}
                disabled={ro}
                onChange={(e) => setNotif({ ...notif, [f.k]: e.target.checked })}
                style={{ marginTop: 3 }}
              />
              <span>
                <strong className="small">{f.label}</strong>
                <span className="muted tiny" style={{ display: "block" }}>
                  {f.help}
                </span>
              </span>
            </label>
          ))}
        </div>
        {!ro ? (
          <div className="flex justify-end" style={{ marginTop: 16 }}>
            <button type="button" className="btn" onClick={() => saveSection("notifications")} disabled={saving !== null}>
              {saving === "notifications" ? "Saving…" : "Save notification preferences"}
            </button>
          </div>
        ) : null}
      </section>
    </>
  );
}
