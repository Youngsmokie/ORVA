"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, VENDOR_STATUS_LABEL, badgeTone, BUSINESS_CATEGORIES, GHANA_REGIONS } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type V = {
  id: string;
  slug: string;
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  businessCategory: string;
  location: string;
  status: string;
  statusNote: string | null;
  commissionRate: number | null;
  subaccount: { code: string; status: string; isVerified: boolean; isMock: boolean; lastError: string | null } | null;
  productCount: number;
  pendingProducts: number;
  revenueMinor: number;
  earningsMinor: number;
  commissionMinor: number;
  createdAt: string;
  approvedAt: string | null;
  emailVerified: boolean;
};
type Payload = { vendors: V[]; counts: { pending: number; approved: number; suspended: number; rejected: number; total: number } };

type Draft = {
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  businessCategory: string;
  region: string;
  city: string;
  location: string;
  description: string;
  commissionRate: string;
  password: string;
  status: "approved" | "pending";
  settlementBankName: string;
  settlementBankCode: string;
  settlementAccountNumber: string;
  settlementAccountName: string;
};

const EMPTY_DRAFT: Draft = {
  businessName: "",
  ownerName: "",
  email: "",
  phone: "",
  businessCategory: BUSINESS_CATEGORIES[0],
  region: GHANA_REGIONS[0],
  city: "",
  location: "",
  description: "",
  commissionRate: "",
  password: "",
  status: "approved",
  settlementBankName: "",
  settlementBankCode: "",
  settlementAccountNumber: "",
  settlementAccountName: "",
};

type CreatedResult = {
  vendor: {
    id: string;
    slug: string;
    businessName: string;
    ownerName: string;
    email: string;
    status: string;
    temporaryPassword?: string;
  };
  subaccountOk: boolean;
  subaccountMessage?: string;
  message: string;
};

const TABS = [
  { k: "", label: "All", key: "total" },
  { k: "pending", label: "Pending review", key: "pending" },
  { k: "approved", label: "Approved", key: "approved" },
  { k: "suspended", label: "Suspended", key: "suspended" },
  { k: "rejected", label: "Rejected", key: "rejected" },
];

export default function AdminVendorsPage() {
  const toast = useToast();
  const [tab, setTab] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState<Draft>({ ...EMPTY_DRAFT });
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (tab) sp.set("status", tab);
      if (search) sp.set("q", search);
      setData(await api<Payload>(`/api/admin/vendors${sp.toString() ? `?${sp}` : ""}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load vendors.");
    } finally {
      setLoading(false);
    }
  }, [tab, search]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setCanManage(Boolean(r.admin && ["super_admin", "admin"].includes(r.admin.role))))
      .catch(() => setCanManage(false));
  }, []);

  function setField<K extends keyof Draft>(key: K, value: Draft[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function openAdd() {
    setForm({ ...EMPTY_DRAFT });
    setAddError(null);
    setCreated(null);
    setAddOpen(true);
  }

  function closeAdd() {
    if (addBusy) return;
    setAddOpen(false);
    setAddError(null);
    setCreated(null);
  }

  async function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    if (form.businessName.trim().length < 2) return toast("Enter the business name (at least 2 characters).", "info");
    if (!form.ownerName.trim()) return toast("Enter the owner's full name.", "info");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) return toast("Enter a valid business email address.", "info");
    if (form.phone.replace(/\D/g, "").length < 7) return toast("Enter a valid phone number.", "info");
    if (!form.location.trim()) return toast("Enter a business location.", "info");
    if (form.password && (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password))) {
      return toast("The initial password must be at least 8 characters and include a letter and a number.", "info");
    }
    if (form.commissionRate.trim() !== "") {
      const rate = Number(form.commissionRate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 50) return toast("Commission must be between 0 and 50 (%).", "info");
    }
    const hasSettlement = Boolean(form.settlementBankName.trim() || form.settlementBankCode.trim() || form.settlementAccountNumber.trim() || form.settlementAccountName.trim());
    if (hasSettlement) {
      if (!form.settlementBankName.trim() || !form.settlementAccountName.trim() || !/^\d{8,20}$/.test(form.settlementAccountNumber.replace(/\s/g, ""))) {
        return toast("To add settlement details now, enter the bank name, a valid account number (8–20 digits) and the account name.", "info");
      }
    }

    setAddBusy(true);
    setAddError(null);
    try {
      const res = await api<CreatedResult>("/api/admin/vendors", {
        method: "POST",
        json: {
          businessName: form.businessName.trim(),
          ownerName: form.ownerName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          businessCategory: form.businessCategory,
          region: form.region,
          city: form.city.trim() || undefined,
          location: form.location.trim(),
          description: form.description.trim() || undefined,
          commissionRate: form.commissionRate.trim() === "" ? null : Number(form.commissionRate.trim()),
          password: form.password || undefined,
          status: form.status,
          settlementBankName: form.settlementBankName.trim() || undefined,
          settlementBankCode: form.settlementBankCode.trim() || undefined,
          settlementAccountNumber: form.settlementAccountNumber.trim() || undefined,
          settlementAccountName: form.settlementAccountName.trim() || undefined,
        },
      });
      setCreated(res);
      toast(res.message, res.subaccountOk ? "success" : "info");
      setForm({ ...EMPTY_DRAFT });
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not create the vendor.";
      setAddError(msg);
      toast(msg, "error");
    } finally {
      setAddBusy(false);
    }
  }

  async function copySignInDetails() {
    const v = created?.vendor;
    if (!v) return;
    const lines = [
      `ORVA vendor dashboard: ${window.location.origin}/vendor`,
      `Business: ${v.businessName}`,
      `Email: ${v.email}`,
      v.temporaryPassword ? `Temporary password: ${v.temporaryPassword}` : "",
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast("Vendor sign-in details copied.", "success");
    } catch {
      toast("Could not copy automatically — select the details and copy them manually.", "error");
    }
  }

  const vendors = data?.vendors || [];
  const c = data?.counts;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Marketplace partners</span>
          <h1 className="serif">Vendors.</h1>
          <p className="muted small">Review applications, approve stores, manage settlement accounts and commission overrides.</p>
        </div>
        <div className="flex gap-2 wrap">
          {canManage ? (
            <button type="button" className="btn btn-sm" onClick={openAdd}>
              + Add vendor
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Filter vendors by status">
          {TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={`chip ${tab === t.k ? "active" : ""}`} onClick={() => setTab(t.k)}>
              {t.label} <span style={{ opacity: 0.6 }}>{c ? (t.key === "pending" ? c.pending + 0 : (c as any)[t.key] ?? 0) : 0}</span>
            </button>
          ))}
        </div>
        <form
          className="input-group"
          style={{ maxWidth: 300 }}
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <input className="input" placeholder="Business, owner or email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search vendors" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading vendors…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : vendors.length === 0 ? (
        <div className="empty-state">
          <h3>No vendors found</h3>
          <p>{tab || search ? "No vendors match this view." : "When a business applies to sell on ORVA, their application appears here for review — or add a vendor directly."}</p>
          {tab || search ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setTab(""); setQ(""); setSearch(""); }}>
              Clear filters
            </button>
          ) : canManage ? (
            <button type="button" className="btn btn-sm" onClick={openAdd}>
              + Add vendor
            </button>
          ) : null}
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Category / location</th>
                <th>Status</th>
                <th>Payout account</th>
                <th className="num">Products</th>
                <th className="num">Revenue</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => (
                <tr key={v.id}>
                  <td>
                    <Link href={`/admin/vendors/${v.id}`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                      {v.businessName}
                    </Link>
                    <span className="muted tiny" style={{ display: "block" }}>
                      {v.ownerName} · {v.email}
                    </span>
                    <span className="muted tiny" style={{ display: "block" }}>
                      Applied {formatDate(v.createdAt)} {!v.emailVerified ? "· email unverified" : ""}
                    </span>
                  </td>
                  <td className="small">
                    {v.businessCategory}
                    <span className="muted tiny" style={{ display: "block" }}>{v.location}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${badgeTone(v.status)}`}>{VENDOR_STATUS_LABEL[v.status] || v.status}</span>
                    {v.statusNote && v.status !== "approved" ? (
                      <span className="muted tiny" style={{ display: "block", marginTop: 3, maxWidth: 220 }}>
                        {v.statusNote}
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {v.subaccount ? (
                      <>
                        <span className={`badge badge-${v.subaccount.isMock ? "muted" : v.subaccount.isVerified && v.subaccount.status === "active" ? "success" : "warn"}`}>{v.subaccount.isMock ? "Mock mode" : v.subaccount.isVerified ? "Verified" : v.subaccount.status || "Pending"}</span>
                        <span className="muted tiny" style={{ display: "block", marginTop: 3, wordBreak: "break-all" }}>{v.subaccount.code}</span>
                      </>
                    ) : (
                      <span className="badge badge-muted">Not set up</span>
                    )}
                  </td>
                  <td className="num">
                    {v.productCount}
                    {v.pendingProducts > 0 ? <span className="muted tiny" style={{ display: "block" }}>{v.pendingProducts} pending</span> : null}
                  </td>
                  <td className="num">
                    {formatMoney(v.revenueMinor)}
                    <span className="muted tiny" style={{ display: "block" }}>{v.commissionRate !== null ? `${v.commissionRate}% comm.` : "default comm."}</span>
                  </td>
                  <td className="right">
                    <Link href={`/admin/vendors/${v.id}`} className="btn btn-outline btn-sm">
                      {v.status === "pending" ? "Review" : "Open"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {addOpen ? (
        <div
          className="modal-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeAdd();
          }}
        >
          <div className="modal wide" role="dialog" aria-modal="true" aria-labelledby="add-vendor-title">
            {created ? (
              <>
                <div className="modal-head">
                  <div>
                    <span className="eyebrow no-line">Vendor created</span>
                    <h3 id="add-vendor-title" className="serif">{created.vendor.businessName}</h3>
                  </div>
                  <button type="button" className="drawer-close" onClick={closeAdd} aria-label="Close">
                    ✕
                  </button>
                </div>
                <div className="modal-body">
                  <div className={`notice ${created.subaccountOk ? "success" : "warn"} mb-2`}>
                    {created.message}
                    {!created.subaccountOk && created.subaccountMessage ? ` ${created.subaccountMessage}` : ""}
                  </div>
                  <div className="panel card-pad" style={{ background: "var(--cream-2)" }}>
                    <p className="small" style={{ marginTop: 0 }}>
                      <strong>Owner:</strong> {created.vendor.ownerName}
                      <br />
                      <strong>Business email:</strong> {created.vendor.email}
                      <br />
                      <strong>Status:</strong>{" "}
                      <span className={`badge badge-${badgeTone(created.vendor.status)}`}>{VENDOR_STATUS_LABEL[created.vendor.status] || created.vendor.status}</span>
                    </p>
                    {created.vendor.temporaryPassword ? (
                      <div className="field" style={{ marginBottom: 0 }}>
                        <span className="label">Temporary password — shown once</span>
                        <div className="flex gap-2 items-center wrap">
                          <code style={{ background: "#fff", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 12px", fontSize: "0.95rem", wordBreak: "break-all" }}>
                            {created.vendor.temporaryPassword}
                          </code>
                          <button type="button" className="btn btn-outline btn-sm" onClick={copySignInDetails}>
                            Copy sign-in details
                          </button>
                        </div>
                        <p className="muted tiny" style={{ margin: 0 }}>
                          Share this securely with the vendor. They sign in at <strong>/vendor</strong> with their email and this password, and should change it after signing in.
                        </p>
                      </div>
                    ) : (
                      <p className="muted small" style={{ marginBottom: 0 }}>
                        The vendor signs in at <strong>/vendor</strong> with the email and password you set.
                      </p>
                    )}
                  </div>
                </div>
                <div className="modal-foot">
                  <Link href={`/admin/vendors/${created.vendor.id}`} className="btn btn-sm" onClick={closeAdd}>
                    Open vendor page
                  </Link>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      setCreated(null);
                      setForm({ ...EMPTY_DRAFT });
                      setAddError(null);
                    }}
                  >
                    Add another
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={closeAdd}>
                    Done
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={submitAdd}>
                <div className="modal-head">
                  <div>
                    <span className="eyebrow no-line">Marketplace partners</span>
                    <h3 id="add-vendor-title" className="serif">Add a vendor.</h3>
                  </div>
                  <button type="button" className="drawer-close" onClick={closeAdd} aria-label="Close">
                    ✕
                  </button>
                </div>
                <div className="modal-body">
                  {addError ? <div className="notice danger mb-2 small">{addError}</div> : null}
                  <div className="form-grid">
                    <div className="field">
                      <label className="label" htmlFor="nv-business">Business name *</label>
                      <input id="nv-business" className="input" value={form.businessName} onChange={(e) => setField("businessName", e.target.value)} placeholder="e.g. Kente & Co." required />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-owner">Owner&apos;s full name *</label>
                      <input id="nv-owner" className="input" value={form.ownerName} onChange={(e) => setField("ownerName", e.target.value)} placeholder="e.g. Abena Mensah" required />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-email">Business email *</label>
                      <input id="nv-email" className="input" type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} placeholder="vendor@example.com" autoComplete="off" required />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-phone">Phone *</label>
                      <input id="nv-phone" className="input" value={form.phone} onChange={(e) => setField("phone", e.target.value)} placeholder="e.g. 024 555 0123" required />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-category">Business category *</label>
                      <select id="nv-category" className="select" value={form.businessCategory} onChange={(e) => setField("businessCategory", e.target.value)}>
                        {BUSINESS_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-region">Region *</label>
                      <select id="nv-region" className="select" value={form.region} onChange={(e) => setField("region", e.target.value)}>
                        {GHANA_REGIONS.map((region) => (
                          <option key={region} value={region}>{region}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-city">City / town</label>
                      <input id="nv-city" className="input" value={form.city} onChange={(e) => setField("city", e.target.value)} placeholder="e.g. Accra" />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-location">Location / address *</label>
                      <input id="nv-location" className="input" value={form.location} onChange={(e) => setField("location", e.target.value)} placeholder="e.g. Osu, Accra" required />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-commission">Commission override (%)</label>
                      <input id="nv-commission" className="input" type="number" min="0" max="50" step="0.01" value={form.commissionRate} onChange={(e) => setField("commissionRate", e.target.value)} placeholder="Leave blank for the default rate" />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="nv-status">Account status</label>
                      <select id="nv-status" className="select" value={form.status} onChange={(e) => setField("status", e.target.value as Draft["status"])}>
                        <option value="approved">Approved — store live immediately</option>
                        <option value="pending">Pending review</option>
                      </select>
                    </div>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="nv-password">Initial password (optional)</label>
                    <input id="nv-password" className="input" type="text" value={form.password} onChange={(e) => setField("password", e.target.value)} placeholder="Leave blank to generate a secure temporary password" autoComplete="new-password" />
                    <span className="muted tiny">At least 8 characters with a letter and a number. Leave blank and ORVA will generate one and show it once after creation.</span>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="nv-description">Business description</label>
                    <textarea id="nv-description" className="textarea" value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Optional — shown on the vendor's public storefront." />
                  </div>

                  <div className="panel card-pad" style={{ background: "var(--cream-2)", marginBottom: 0 }}>
                    <strong className="small">Settlement bank details</strong> <span className="muted tiny">optional</span>
                    <p className="muted tiny" style={{ margin: "4px 0 12px" }}>
                      Needed for live Paystack payouts to the vendor. You can also add or change these later on the vendor page.
                    </p>
                    <div className="form-grid">
                      <div className="field">
                        <label className="label" htmlFor="nv-bank">Bank name</label>
                        <input id="nv-bank" className="input" value={form.settlementBankName} onChange={(e) => setField("settlementBankName", e.target.value)} placeholder="e.g. Ecobank Ghana" />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="nv-bank-code">Bank code</label>
                        <input id="nv-bank-code" className="input" value={form.settlementBankCode} onChange={(e) => setField("settlementBankCode", e.target.value)} placeholder="e.g. 058 (for live Paystack payouts)" />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="nv-account-number">Account number</label>
                        <input id="nv-account-number" className="input" inputMode="numeric" value={form.settlementAccountNumber} onChange={(e) => setField("settlementAccountNumber", e.target.value)} placeholder="8–20 digits" />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor="nv-account-name">Account name</label>
                        <input id="nv-account-name" className="input" value={form.settlementAccountName} onChange={(e) => setField("settlementAccountName", e.target.value)} placeholder="Name on the bank account" />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="modal-foot">
                  <button type="button" className="btn btn-outline btn-sm" onClick={closeAdd} disabled={addBusy}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-sm" disabled={addBusy}>
                    {addBusy ? "Creating…" : "Create vendor"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
