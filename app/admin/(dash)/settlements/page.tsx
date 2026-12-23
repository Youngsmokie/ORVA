"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Settlement = {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorEmail: string;
  amountMinor: number;
  currency: string;
  status: string;
  payoutMethod: string;
  reference: string | null;
  note: string | null;
  error: string | null;
  bankName: string | null;
  accountName: string | null;
  accountNumberLast4: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  failedAt: string | null;
  createdAt: string;
  orderCount: number;
};

type Payload = {
  settlements: Settlement[];
  totals: { pendingApprovalMinor: number; approvedMinor: number; processingMinor: number; paidMinor: number };
  settlementMode: "manual" | "auto";
};

type Vendor = { id: string; businessName: string; status: string; subaccount?: { isMock: boolean } | null };

const STATUS_LABEL: Record<string, string> = {
  pending_approval: "Awaiting approval",
  approved: "Approved — payout pending",
  processing: "Processing",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
};

const FILTERS = [
  { k: "", label: "All" },
  { k: "pending_approval", label: "Awaiting approval" },
  { k: "approved", label: "Approved" },
  { k: "paid", label: "Paid" },
  { k: "failed", label: "Failed" },
  { k: "cancelled", label: "Cancelled" },
];

function statusTone(status: string): string {
  if (status === "paid") return "success";
  if (status === "failed") return "danger";
  if (status === "pending_approval") return "warn";
  return badgeTone(status);
}

export default function AdminSettlementsPage() {
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [vendorId, setVendorId] = useState("");
  const [canManage, setCanManage] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, v, auth] = await Promise.all([
        api<Payload>("/api/admin/settlements"),
        api<{ vendors: Vendor[] }>("/api/admin/vendors?status=approved"),
        api<{ admin: { role: string } | null }>("/api/admin/auth"),
      ]);
      setData(s);
      setVendors(v.vendors || []);
      setCanManage(Boolean(auth.admin && ["super_admin", "admin"].includes(auth.admin.role)));
      setVendorId((cur) => cur || (v.vendors || [])[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load settlements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(id: string, body: Record<string, unknown>, okMessage?: string) {
    setBusy(`${id}:${body.action}`);
    try {
      const res = await api<{ message?: string }>("/api/admin/settlements", { method: "POST", json: { id, ...body } });
      toast(res.message || okMessage || "Settlement updated.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the settlement.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function createForVendor() {
    if (!vendorId) return toast("Choose an approved vendor first.", "info");
    if (!window.confirm("Request a settlement for all of this vendor's eligible earnings?")) return;
    setBusy("create");
    try {
      const res = await api<{ message?: string }>("/api/admin/settlements", { method: "POST", json: { action: "create", vendorId } });
      toast(res.message || "Settlement requested.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not create the settlement.", "error");
    } finally {
      setBusy(null);
    }
  }

  const rows = useMemo(() => (data?.settlements || []).filter((s) => !tab || s.status === tab), [data, tab]);
  const t = data?.totals;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Finance</span>
          <h1 className="serif">Vendor settlements.</h1>
          <p className="muted small">
            Eligible vendor earnings, approval workflow and bank-transfer records. Paystack split payments send each vendor&apos;s share to their subaccount at checkout; this ledger tracks payouts of eligible earnings.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {data ? (
        <div className="notice mb-2 small" style={{ background: "var(--cream-2)" }}>
          <strong>Settlement policy:</strong>{" "}
          {data.settlementMode === "manual"
            ? "manual approval — an administrator approves every vendor settlement request before payout."
            : "auto-approve — vendor requests are approved automatically, but ORVA must still transfer funds and record the payout reference."}{" "}
          <Link href="/admin/settings" style={{ textDecoration: "underline" }}>Change in Settings</Link>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="loading-block"><span className="spinner" /> Loading settlements…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>Retry</button>
        </div>
      ) : data ? (
        <>
          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">Awaiting approval</div>
              <strong className="stat-value">{formatMoney(t?.pendingApprovalMinor || 0)}</strong>
              <div className="stat-sub">Needs an admin decision</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Approved / processing</div>
              <strong className="stat-value">{formatMoney((t?.approvedMinor || 0) + (t?.processingMinor || 0))}</strong>
              <div className="stat-sub">Transfer then record reference</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Paid out</div>
              <strong className="stat-value">{formatMoney(t?.paidMinor || 0)}</strong>
              <div className="stat-sub">Recorded with payout reference</div>
            </div>
          </div>

          {canManage ? (
            <div className="panel card-pad mb-2">
              <div className="panel-head">
                <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Request a settlement for a vendor</h2>
              </div>
              <div className="flex gap-2 wrap items-end">
                <div className="field" style={{ flex: "1 1 280px", marginBottom: 0 }}>
                  <label className="label" htmlFor="settle-vendor">Approved vendor</label>
                  <select id="settle-vendor" className="select" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                    {vendors.length === 0 ? <option value="">No approved vendors</option> : null}
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>{v.businessName}</option>
                    ))}
                  </select>
                </div>
                <button type="button" className="btn btn-sm" onClick={createForVendor} disabled={busy === "create" || !vendorId}>
                  {busy === "create" ? "Creating…" : "Request settlement"}
                </button>
              </div>
              <p className="muted tiny" style={{ margin: "8px 0 0" }}>
                This attaches all eligible paid-order earnings not already in a settlement. A vendor with no eligible earnings returns an error explaining why.
              </p>
            </div>
          ) : null}

          <div className="chips mb-2" role="tablist" aria-label="Filter settlements by status">
            {FILTERS.map((f) => (
              <button key={f.k} type="button" role="tab" aria-selected={tab === f.k} className={`chip ${tab === f.k ? "active" : ""}`} onClick={() => setTab(f.k)}>
                {f.label} <span style={{ opacity: 0.6 }}>{(data.settlements || []).filter((s) => !f.k || s.status === f.k).length}</span>
              </button>
            ))}
          </div>

          {rows.length === 0 ? (
            <div className="empty-state">
              <h3>No settlements in this view</h3>
              <p>Vendor requests and admin-created settlements appear here. Eligible earnings are paid orders with no open refund and not yet attached to a settlement.</p>
            </div>
          ) : (
            <div className="table-wrap panel" style={{ padding: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Vendor / requested</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                    <th>Bank details</th>
                    <th>Reference / note</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const working = Boolean(busy && busy.startsWith(`${s.id}:`));
                    return (
                      <tr key={s.id}>
                        <td className="small">
                          <Link href={`/admin/vendors/${s.vendorId}`} style={{ fontWeight: 600, textDecoration: "underline" }}>{s.vendorName}</Link>
                          <span className="muted tiny" style={{ display: "block" }}>{formatDateTime(s.createdAt)} · {s.orderCount} order{s.orderCount === 1 ? "" : "s"}</span>
                        </td>
                        <td className="num">{formatMoney(s.amountMinor)}</td>
                        <td>
                          <span className={`badge badge-${statusTone(s.status)}`}>{STATUS_LABEL[s.status] || s.status}</span>
                          {s.approvedAt ? <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>Approved {formatDateTime(s.approvedAt)}</span> : null}
                          {s.paidAt ? <span className="muted tiny" style={{ display: "block" }}>Paid {formatDateTime(s.paidAt)}</span> : null}
                          {s.error ? <span className="tiny" style={{ display: "block", color: "var(--danger)", marginTop: 3 }}>{s.error}</span> : null}
                        </td>
                        <td className="small">
                          {s.bankName ? (
                            <>
                              {s.bankName}
                              <span className="muted tiny" style={{ display: "block" }}>{s.accountName} · ••••{s.accountNumberLast4 || "----"}</span>
                            </>
                          ) : (
                            <span className="muted">Not on file</span>
                          )}
                        </td>
                        <td className="small">
                          {s.reference ? <strong>{s.reference}</strong> : <span className="muted">—</span>}
                          {s.note ? <span className="muted tiny" style={{ display: "block" }}>{s.note}</span> : null}
                        </td>
                        <td>
                          {canManage ? (
                            <div className="flex gap-1 wrap">
                              {s.status === "pending_approval" ? (
                                <>
                                  <button type="button" className="btn btn-success btn-xs" disabled={working} onClick={() => act(s.id, { action: "approve" })}>
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-outline btn-xs"
                                    disabled={working}
                                    onClick={() => {
                                      if (window.confirm("Cancel this settlement request? The earnings become eligible again.")) act(s.id, { action: "cancel" });
                                    }}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : null}
                              {["approved", "processing"].includes(s.status) ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-success btn-xs"
                                    disabled={working}
                                    onClick={() => {
                                      const reference = window.prompt("Transfer reference (bank or Paystack reference). Only enter this after the money has been sent:");
                                      if (!reference) return;
                                      const note = window.prompt("Optional payout note (leave blank if none):") || undefined;
                                      act(s.id, { action: "mark_paid", reference, note });
                                    }}
                                  >
                                    Mark paid
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger-soft btn-xs"
                                    disabled={working}
                                    onClick={() => {
                                      const reason = window.prompt("Why did this payout fail? Its earnings will become eligible to request again:");
                                      if (!reason) return;
                                      act(s.id, { action: "mark_failed", reason });
                                    }}
                                  >
                                    Mark failed
                                  </button>
                                  {s.status === "approved" ? (
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-xs"
                                      disabled={working}
                                      onClick={() => {
                                        if (window.confirm("Cancel this approved settlement? The earnings become eligible again.")) act(s.id, { action: "cancel" });
                                      }}
                                    >
                                      Cancel
                                    </button>
                                  ) : null}
                                </>
                              ) : null}
                              {["paid", "failed", "cancelled"].includes(s.status) ? <span className="muted tiny">Final</span> : null}
                            </div>
                          ) : (
                            <span className="muted tiny">View only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
