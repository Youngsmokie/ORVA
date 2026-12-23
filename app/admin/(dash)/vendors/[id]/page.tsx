"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, formatDateTime, VENDOR_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Doc = { id: string; kind: string; fileName: string; storagePath: string; mimeType: string | null; sizeBytes: number; createdAt: string };
type Product = { id: string; name: string; slug: string; priceMinor: number; stockQuantity: number; status: string; approvalStatus: string; soldCount: number; updatedAt: string; imageUrl: string | null };
type Order = { id: string; orderNumber: string; status: string; paymentStatus: string; placedAt: string; paidAt: string | null; totalMinor: number; fulfilmentStatus: string; itemsSubtotalMinor: number; vendorEarnMinor: number; commissionMinor: number };
type Payload = {
  vendor: {
    id: string; slug: string; ownerName: string; businessName: string; email: string; phone: string; description: string; businessCategory: string;
    location: string; city: string; region: string; businessRegNo: string; tin: string; website: string; logoUrl: string | null;
    status: string; statusNote: string | null; settlementBankName: string; settlementBankCode: string; settlementAccountNumber: string; settlementAccountName: string;
    commissionRate: number | null; effectiveCommissionRate: number; defaultCommissionRate: number; createdAt: string; approvedAt: string | null; emailVerified: boolean;
  };
  subaccount: { code: string; status: string; isVerified: boolean; isMock: boolean; businessName: string; bankName: string; bankCode: string; accountLast4: string; accountName: string; percentage: number; lastError: string | null; updatedAt: string } | null;
  history: { status: string; note: string | null; actorType: string; createdAt: string }[];
  documents: Doc[];
  products: Product[];
  orders: Order[];
  monthly: { month: string; orders: number; revenueMinor: number; earningsMinor: number; commissionMinor: number }[];
  banks: { name: string; code: string }[];
  paystackMode: string;
};

const STATUSES = ["pending", "more_info", "approved", "rejected", "suspended"];

export default function AdminVendorDetailPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [newStatus, setNewStatus] = useState("approved");
  const [statusNote, setStatusNote] = useState("");
  const [rate, setRate] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [acctNumber, setAcctNumber] = useState("");
  const [acctName, setAcctName] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api<Payload>(`/api/admin/vendors/${id}`);
      setData(res);
      setBankName(res.vendor.settlementBankName || res.subaccount?.bankName || "");
      setBankCode(res.vendor.settlementBankCode || res.subaccount?.bankCode || "");
      setAcctNumber(res.vendor.settlementAccountNumber || "");
      setAcctName(res.vendor.settlementAccountName || "");
      setRate(res.vendor.commissionRate === null ? "" : String(res.vendor.commissionRate));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this vendor.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setCanManage(r.admin ? ["super_admin", "admin"].includes(r.admin.role) : false))
      .catch(() => setCanManage(false));
  }, [load]);

  async function patch(body: Record<string, unknown>, key: string, success?: string): Promise<any | null> {
    setBusy(key);
    try {
      const res = await api<any>(`/api/admin/vendors/${id}`, { method: "PATCH", json: body });
      toast(success || res.message || "Saved.", res.subaccountOk === false ? "error" : "success");
      await load();
      return res;
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update this vendor.", "error");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function changeStatus(e: React.FormEvent) {
    e.preventDefault();
    const v = data?.vendor;
    if (!v) return;
    if (["rejected", "more_info", "suspended"].includes(newStatus) && statusNote.trim().length < 3) {
      toast("Add a short note explaining the decision — the vendor receives it.", "info");
      return;
    }
    const confirmMsg =
      newStatus === "approved"
        ? "Approve this vendor? Their store and approved products go live, and a Paystack subaccount will be created or attached."
        : newStatus === "suspended"
          ? "Suspend this vendor? Their products will be hidden from shoppers immediately."
          : `Change vendor status to “${VENDOR_STATUS_LABEL[newStatus] || newStatus}”?`;
    if (!window.confirm(confirmMsg)) return;
    const res = await patch({ action: "status", status: newStatus, note: statusNote.trim() || undefined }, "status");
    if (res) setStatusNote("");
  }

  async function saveCommission(e: React.FormEvent) {
    e.preventDefault();
    const raw = rate.trim();
    if (raw !== "" && (Number.isNaN(Number(raw)) || Number(raw) < 0 || Number(raw) > 50)) return toast("Commission must be between 0 and 50 (%).", "info");
    await patch({ action: "commission", rate: raw === "" ? null : Number(raw) }, "commission", "Commission setting saved.");
  }

  async function saveSettlement(e: React.FormEvent) {
    e.preventDefault();
    if (!bankName.trim() || !acctNumber.trim() || !acctName.trim()) return toast("Bank name, account number and account name are required.", "info");
    await patch({ action: "settlement", bankName: bankName.trim(), bankCode: bankCode.trim() || null, accountNumber: acctNumber.trim(), accountName: acctName.trim() }, "settlement", "Settlement bank details saved.");
  }

  async function subaccountAction(action: "subaccount" | "refresh_subaccount") {
    await patch({ action }, action, action === "subaccount" ? "Subaccount created." : "Subaccount refreshed.");
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading vendor…</div>;
  if (error || !data) {
    return (
      <div className="error-block">
        {error || "Vendor not found."}{" "}
        <Link href="/admin/vendors" className="btn-link">
          Back to vendors
        </Link>
      </div>
    );
  }
  const v = data.vendor;
  const sub = data.subaccount;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Vendor review</span>
          <h1 className="serif">{v.businessName}</h1>
          <div className="flex gap-2 wrap items-center" style={{ marginTop: 4 }}>
            <span className={`badge badge-${badgeTone(v.status)}`}>{VENDOR_STATUS_LABEL[v.status] || v.status}</span>
            <span className="muted tiny">Applied {formatDate(v.createdAt)}{v.approvedAt ? ` · approved ${formatDate(v.approvedAt)}` : ""}</span>
            {!v.emailVerified ? <span className="badge badge-warn">Email unverified</span> : null}
          </div>
        </div>
        <div className="flex gap-2 wrap">
          {v.status === "approved" ? (
            <Link href={`/vendors/${v.slug}`} className="btn btn-outline btn-sm" target="_blank">
              Public storefront ↗
            </Link>
          ) : null}
          <Link href="/admin/vendors" className="btn btn-outline btn-sm">
            ← All vendors
          </Link>
        </div>
      </div>

      {v.statusNote ? (
        <div className={`notice ${v.status === "rejected" || v.status === "suspended" ? "danger" : "warn"} mb-2 small`}>
          <strong>Last note to vendor:</strong> {v.statusNote}
        </div>
      ) : null}

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Business profile
              </h2>
              <span className="muted tiny">Effective commission: {v.effectiveCommissionRate}%</span>
            </div>
            <div className="grid-2">
              <div>
                <p className="small" style={{ margin: "0 0 8px" }}>
                  <strong>{v.ownerName}</strong>
                  <br />
                  {v.businessCategory}
                  <br />
                  {v.location || [v.city, v.region].filter(Boolean).join(", ")}
                  <br />
                  {v.email}
                  {v.phone ? ` · ${v.phone}` : ""}
                  {v.website ? (
                    <>
                      <br />
                      <span className="muted">Website / social:</span> {v.website}
                    </>
                  ) : null}
                </p>
                <p className="muted small" style={{ margin: 0 }}>{v.description}</p>
              </div>
              <div>
                <p className="small" style={{ margin: "0 0 8px" }}>
                  <strong>Registration</strong>
                  <br />
                  Reg. no.: {v.businessRegNo || "—"}
                  <br />
                  TIN: {v.tin || "—"}
                  <br />
                  <span className="muted">City / region:</span> {[v.city, v.region].filter(Boolean).join(", ") || "—"}
                </p>
                <p className="small" style={{ margin: 0 }}>
                  <strong>Settlement details on file</strong>
                  <br />
                  {v.settlementBankName || "—"}
                  {v.settlementBankCode ? ` (${v.settlementBankCode})` : ""}
                  <br />
                  {v.settlementAccountNumber ? `Acct: ••••${v.settlementAccountNumber.slice(-4)} (${v.settlementAccountNumber.length} digits)` : "No account number"}
                  <br />
                  {v.settlementAccountName || "—"}
                </p>
              </div>
            </div>
          </section>

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Verification documents
              </h2>
              <span className="muted tiny">{data.documents.length} file{data.documents.length === 1 ? "" : "s"}</span>
            </div>
            {data.documents.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No documents uploaded yet. You can still approve the vendor or request documents with a status note.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Type</th>
                      <th>Uploaded</th>
                      <th className="num">Size</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.documents.map((d) => (
                      <tr key={d.id}>
                        <td className="small">{d.fileName}</td>
                        <td className="small">{d.kind.replace(/_/g, " ")}</td>
                        <td className="small muted">{formatDate(d.createdAt)}</td>
                        <td className="num small muted">{d.sizeBytes ? `${Math.max(1, Math.round(d.sizeBytes / 1024))} KB` : "—"}</td>
                        <td className="right">
                          <a href={`/api/admin/vendors/${id}/documents/${d.id}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
                            Open
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted tiny" style={{ margin: "8px 0 0" }}>Documents are stored privately and served only to signed-in administrators through an access-checked endpoint.</p>
          </section>

          {data.monthly.length > 0 ? (
            <section className="panel card-pad mb-2">
              <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                Sales by month
              </h2>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="num">Orders</th>
                      <th className="num">Gross item sales</th>
                      <th className="num">Commission</th>
                      <th className="num">Vendor earnings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.monthly.map((m) => (
                      <tr key={m.month}>
                        <td className="strong">{m.month}</td>
                        <td className="num">{m.orders}</td>
                        <td className="num">{formatMoney(m.revenueMinor)}</td>
                        <td className="num">{formatMoney(m.commissionMinor)}</td>
                        <td className="num">{formatMoney(m.earningsMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Products
              </h2>
              <Link href={`/admin/products?vendorId=${id}`} className="btn-link small">
                Manage in catalogue
              </Link>
            </div>
            {data.products.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>This vendor has not listed any products yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">Price</th>
                      <th className="num">Stock</th>
                      <th>Approval</th>
                      <th>Visibility</th>
                      <th className="num">Sold</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.products.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 34, height: 34, borderRadius: 7, objectFit: "cover", flex: "0 0 34px" }} />
                            <Link href={`/admin/products/${p.id}`} style={{ textDecoration: "underline" }}>
                              {p.name}
                            </Link>
                          </div>
                        </td>
                        <td className="num">{formatMoney(p.priceMinor)}</td>
                        <td className="num">{p.stockQuantity}</td>
                        <td>
                          <span className={`badge badge-${p.approvalStatus === "approved" ? "success" : p.approvalStatus === "rejected" ? "danger" : "warn"}`}>{p.approvalStatus}</span>
                        </td>
                        <td>
                          <span className="badge badge-muted">{p.status}</span>
                        </td>
                        <td className="num">{p.soldCount}</td>
                        <td className="right">
                          <Link href={`/admin/products/${p.id}`} className="btn btn-outline btn-sm">
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel card-pad">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Recent orders
            </h2>
            {data.orders.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No orders containing this vendor&apos;s products yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Fulfilment</th>
                      <th className="num">Items subtotal</th>
                      <th className="num">Commission</th>
                      <th className="num">Vendor share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <Link href={`/admin/orders/${o.id}`} style={{ textDecoration: "underline", fontWeight: 600 }}>
                            {o.orderNumber}
                          </Link>
                          <span className="muted tiny" style={{ display: "block" }}>{o.paidAt ? `Paid ${formatDate(o.paidAt)}` : `Placed ${formatDate(o.placedAt)}`} · order total {formatMoney(o.totalMinor)}</span>
                        </td>
                        <td>
                          <span className="badge badge-muted">{String(o.fulfilmentStatus).replace("_", " ")}</span>
                        </td>
                        <td className="num">{formatMoney(o.itemsSubtotalMinor)}</td>
                        <td className="num">{formatMoney(o.commissionMinor)}</td>
                        <td className="num">{formatMoney(o.vendorEarnMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside>
          {canManage ? (
            <section className="card summary-card mb-2">
              <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                Review decision
              </h2>
              <form onSubmit={changeStatus}>
                <div className="field">
                  <label className="label" htmlFor="av-status">
                    Set status
                  </label>
                  <select id="av-status" className="select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {VENDOR_STATUS_LABEL[s] || s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="av-note">
                    Note to vendor {["rejected", "more_info", "suspended"].includes(newStatus) ? "(required)" : "(optional)"}
                  </label>
                  <textarea id="av-note" className="input" rows={3} value={statusNote} onChange={(e) => setStatusNote(e.target.value)} maxLength={600} placeholder={newStatus === "approved" ? "Welcome to ORVA — optional note." : "Explain what you need or why…"} />
                </div>
                <button type="submit" className={`btn btn-sm btn-block ${newStatus === "suspended" || newStatus === "rejected" ? "btn-danger" : ""}`} disabled={busy === "status"}>
                  {busy === "status" ? "Updating…" : newStatus === "approved" ? "Approve vendor & go live" : `Set status: ${VENDOR_STATUS_LABEL[newStatus] || newStatus}`}
                </button>
                <p className="muted tiny" style={{ margin: "8px 0 0" }}>
                  Approving brings the store live and ensures a Paystack subaccount exists. Rejecting, requesting more info or suspending notifies the vendor with your note.
                </p>
              </form>
            </section>
          ) : (
            <div className="notice mb-2 small">Your role ({canManage ? "" : "support"}) can review vendor details but cannot change status, commission or settlement settings.</div>
          )}

          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Paystack subaccount
            </h2>
            {sub ? (
              <>
                <p className="small" style={{ marginTop: 0, wordBreak: "break-all" }}>
                  <strong>{sub.code}</strong>
                  <br />
                  <span className={`badge badge-${sub.isMock ? "muted" : sub.status === "active" && sub.isVerified ? "success" : "warn"}`}>
                    {sub.isMock ? "Mock mode — no real payouts" : sub.status === "active" && sub.isVerified ? "Verified & active" : sub.status || "pending verification"}
                  </span>
                </p>
                <p className="small" style={{ margin: "0 0 8px" }}>
                  Bank: {sub.bankName || "—"}{sub.accountLast4 ? ` · ••••${sub.accountLast4}` : ""}
                  <br />
                  Account name: {sub.accountName || "—"}
                  <br />
                  ORVA charge: {sub.percentage}%
                  <br />
                  Updated {formatDateTime(sub.updatedAt)}
                </p>
                {sub.lastError ? <p className="notice warn small">Paystack: {sub.lastError}</p> : null}
              </>
            ) : (
              <p className="muted small" style={{ marginTop: 0 }}>
                No subaccount yet. {data.paystackMode === "mock" ? "Paystack keys are not configured, so a mock subaccount will be created for local testing." : "Create one once settlement details are confirmed."}
              </p>
            )}
            {canManage ? (
              <div className="flex gap-2 wrap">
                {sub ? (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => subaccountAction("refresh_subaccount")} disabled={busy === "refresh_subaccount"}>
                    {busy === "refresh_subaccount" ? "Checking…" : "Refresh with Paystack"}
                  </button>
                ) : (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => subaccountAction("subaccount")} disabled={busy === "subaccount"}>
                    {busy === "subaccount" ? "Creating…" : "Create subaccount"}
                  </button>
                )}
              </div>
            ) : null}
          </section>

          {canManage ? (
            <>
              <section className="card summary-card mb-2">
                <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                  Commission override
                </h2>
                <p className="muted small" style={{ marginTop: 0 }}>
                  Default marketplace commission is {v.defaultCommissionRate}%. Leave empty to use the default rate for this vendor.
                </p>
                <form onSubmit={saveCommission} noValidate>
                  <div className="field">
                    <label className="label" htmlFor="av-rate">
                      Vendor commission (%)
                    </label>
                    <input id="av-rate" className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ""))} placeholder={`Default (${v.defaultCommissionRate}%)`} />
                    <span className="hint">Current effective rate: {v.effectiveCommissionRate}%</span>
                  </div>
                  <button type="submit" className="btn btn-outline btn-sm btn-block" disabled={busy === "commission"}>
                    {busy === "commission" ? "Saving…" : "Save commission"}
                  </button>
                </form>
              </section>

              <section className="card summary-card">
                <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                  Settlement bank
                </h2>
                <p className="muted small" style={{ marginTop: 0 }}>
                  Used to create or update the Paystack subaccount. Changes should be confirmed with the vendor first.
                </p>
                <form onSubmit={saveSettlement} noValidate>
                  <div className="field">
                    <label className="label" htmlFor="av-bank">
                      Bank name
                    </label>
                    <input id="av-bank" className="input" list="av-banks" value={bankName} onChange={(e) => {
                      const val = e.target.value;
                      setBankName(val);
                      const hit = (data.banks || []).find((b) => b.name.toLowerCase() === val.trim().toLowerCase());
                      if (hit) setBankCode(hit.code);
                    }} maxLength={120} placeholder="e.g. GCB Bank" />
                    <datalist id="av-banks">
                      {(data.banks || []).slice(0, 80).map((b) => (
                        <option key={`${b.code}-${b.name}`} value={b.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label className="label" htmlFor="av-bcode">
                        Bank code
                      </label>
                      <input id="av-bcode" className="input" value={bankCode} onChange={(e) => setBankCode(e.target.value)} maxLength={20} placeholder="e.g. 040100" />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="av-acct">
                        Account number
                      </label>
                      <input id="av-acct" className="input" inputMode="numeric" value={acctNumber} onChange={(e) => setAcctNumber(e.target.value.replace(/\s/g, ""))} maxLength={30} />
                    </div>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="av-acctname">
                      Account name
                    </label>
                    <input id="av-acctname" className="input" value={acctName} onChange={(e) => setAcctName(e.target.value)} maxLength={120} />
                  </div>
                  <button type="submit" className="btn btn-outline btn-sm btn-block" disabled={busy === "settlement"}>
                    {busy === "settlement" ? "Saving…" : "Save settlement details"}
                  </button>
                  <p className="muted tiny" style={{ margin: "8px 0 0" }}>
                    Saving settlement details updates the Paystack subaccount when one exists (or creates it if the vendor is approved).
                  </p>
                </form>
              </section>
            </>
          ) : null}

          <section className="card summary-card mt-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Status history
            </h2>
            <div className="order-timeline">
              {data.history.map((h, i) => (
                <div key={i} className={`timeline-item ${i === 0 ? "latest" : ""}`}>
                  <span className="timeline-dot" />
                  <div>
                    <strong style={{ textTransform: "capitalize" }}>{h.status.replace("_", " ")}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>
                      {formatDateTime(h.createdAt)} · {h.actorType}
                    </span>
                    {h.note ? <p className="small" style={{ margin: "3px 0 0" }}>{h.note}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
