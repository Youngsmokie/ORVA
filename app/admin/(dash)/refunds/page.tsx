"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, PAYMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Refund = {
  id: string;
  orderId: string;
  orderNumber: string;
  amountMinor: number;
  reason: string;
  status: string;
  restock: boolean;
  requestedBy: string | null;
  paystackRefundId: string | null;
  paystackRefundStatus: string | null;
  providerResponse: any;
  processedAt: string | null;
  createdAt: string;
  orderPaymentStatus: string;
  orderTotalMinor: number;
  orderPaidMinor: number;
  orderRefundedMinor: number;
  reference: string;
  provider: string;
  mode: string;
  customerName: string;
};

const STATUS_TABS = [
  { k: "", label: "All" },
  { k: "pending", label: "Pending" },
  { k: "processing", label: "Processing" },
  { k: "processed", label: "Processed" },
  { k: "failed", label: "Failed" },
];

function refundLabel(s: string) {
  return s.replace(/_/g, " ");
}

export default function AdminRefundsPage() {
  const toast = useToast();
  const [refunds, setRefunds] = useState<Refund[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ refunds: Refund[] }>("/api/admin/refunds");
      setRefunds(res.refunds);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load refunds.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setCanManage(r.admin ? ["super_admin", "admin"].includes(r.admin.role) : false))
      .catch(() => setCanManage(false));
  }, [load]);

  const filtered = useMemo(() => (refunds || []).filter((r) => !tab || r.status === tab), [refunds, tab]);

  const totals = useMemo(() => {
    const t: Record<string, { count: number; amount: number }> = {};
    for (const r of refunds || []) {
      if (!t[r.status]) t[r.status] = { count: 0, amount: 0 };
      t[r.status].count += 1;
      t[r.status].amount += r.amountMinor;
    }
    return t;
  }, [refunds]);

  async function reconcile(r: Refund) {
    setBusy(r.id);
    try {
      const res = await api<{ status: string; message: string }>("/api/admin/refunds", { method: "PATCH", json: { id: r.id, action: "reconcile" } });
      toast(res.message || `Refund status: ${res.status}`, res.status === "processed" ? "success" : res.status === "failed" ? "error" : "info");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not reconcile that refund.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Finance</span>
          <h1 className="serif">Refunds &amp; reconciliation.</h1>
          <p className="muted small">
            Refunds requested from an order. Live Paystack refunds only settle once Paystack confirms them — use <strong>Reconcile</strong> to fetch the current outcome. Mock refunds settle locally and move no real money.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/payments" className="btn btn-outline btn-sm">
            Payments &amp; splits
          </Link>
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {!canManage ? (
        <div className="notice warn mb-2 small">
          Your role has read-only access to refunds. Only admins and super admins can request, reconcile or act on refunds.
        </div>
      ) : null}

      <div className="stat-grid mb-2">
        <div className="stat-card">
          <span className="stat-label">Processed</span>
          <strong className="stat-value">{formatMoney(totals.processed?.amount || 0)}</strong>
          <span className="stat-sub">{totals.processed?.count || 0} refunds confirmed</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Processing</span>
          <strong className="stat-value">{formatMoney(totals.processing?.amount || 0)}</strong>
          <span className="stat-sub">{totals.processing?.count || 0} awaiting Paystack confirmation</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pending / failed</span>
          <strong className="stat-value">{formatMoney((totals.pending?.amount || 0) + (totals.failed?.amount || 0))}</strong>
          <span className="stat-sub">{(totals.pending?.count || 0) + (totals.failed?.count || 0)} needing attention</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Total refunded</span>
          <strong className="stat-value">{formatMoney((refunds || []).filter((r) => r.status === "processed").reduce((s, r) => s + r.amountMinor, 0))}</strong>
          <span className="stat-sub">{(refunds || []).length} requests on record</span>
        </div>
      </div>

      <div className="chips mb-2" role="tablist" aria-label="Refund status">
        {STATUS_TABS.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={`chip ${tab === t.k ? "active" : ""}`} onClick={() => setTab(t.k)}>
            {t.label}
            <span className="muted tiny" style={{ marginLeft: 6 }}>
              {(t.k ? refunds?.filter((r) => r.status === t.k).length : refunds?.length) || 0}
            </span>
          </button>
        ))}
      </div>

      {loading && !refunds ? (
        <div className="loading-block">
          <span className="spinner" /> Loading refunds…
        </div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h3>{refunds && refunds.length > 0 ? "No refunds match this filter" : "No refunds yet"}</h3>
          <p>Refunds are requested from an order page. Once requested they appear here with their live settlement status.</p>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Refund / order</th>
                <th>Customer</th>
                <th>Reason</th>
                <th>Status</th>
                <th className="num">Amount</th>
                <th className="num">Order paid / refunded</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const isOpen = open === r.id;
                const mockLike = r.provider !== "paystack" || r.mode === "mock";
                return (
                  <RefundRow key={r.id}>
                    <tr>
                      <td className="small">
                        <Link href={`/admin/orders/${r.orderId}`} style={{ textDecoration: "underline", fontWeight: 600 }}>
                          {r.orderNumber}
                        </Link>
                        <span className="muted tiny" style={{ display: "block" }}>
                          {formatDateTime(r.createdAt)} · ref {r.reference}
                        </span>
                        <span className="muted tiny" style={{ display: "block" }}>
                          {r.provider} · {r.mode}
                        </span>
                      </td>
                      <td className="small">{r.customerName || "Customer"}</td>
                      <td className="small" style={{ maxWidth: 240 }}>
                        {r.reason}
                        {r.restock ? (
                          <span className="badge badge-muted" style={{ marginLeft: 4 }}>
                            restock
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <span className={`badge badge-${badgeTone(r.status)}`}>{refundLabel(r.status)}</span>
                        <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>
                          order payment: {PAYMENT_STATUS_LABEL[r.orderPaymentStatus] || r.orderPaymentStatus}
                        </span>
                      </td>
                      <td className="num nowrap">
                        <strong>{formatMoney(r.amountMinor)}</strong>
                      </td>
                      <td className="num nowrap small">
                        {formatMoney(r.orderPaidMinor)}
                        <span className="muted tiny" style={{ display: "block" }}>
                          refunded {formatMoney(r.orderRefundedMinor)} of {formatMoney(r.orderTotalMinor)}
                        </span>
                      </td>
                      <td className="right nowrap">
                        <div className="flex gap-1" style={{ justifyContent: "flex-end" }}>
                          {canManage && r.status !== "processed" ? (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => reconcile(r)} disabled={busy === r.id}>
                              {busy === r.id ? "Reconciling…" : "Reconcile"}
                            </button>
                          ) : null}
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}>
                            {isOpen ? "Hide" : "Details"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isOpen ? (
                      <tr>
                        <td colSpan={7} style={{ background: "var(--cream-2)" }}>
                          <div className="grid-2">
                            <div>
                              <span className="eyebrow no-line tiny">Settlement details</span>
                              <p className="small" style={{ margin: "4px 0 0", lineHeight: 1.7 }}>
                                <strong>Settlement path:</strong>{" "}
                                {mockLike ? "Mock/offline refund — settled locally, no funds moved." : "Paystack refund — outcome confirmed only from Paystack's response."}
                                <br />
                                <strong>Paystack refund id:</strong> {r.paystackRefundId || "—"}
                                <br />
                                <strong>Paystack refund status:</strong> {r.paystackRefundStatus || "—"}
                                <br />
                                <strong>Requested by:</strong> {r.requestedBy || "—"}
                                <br />
                                <strong>Processed at:</strong> {r.processedAt ? formatDateTime(r.processedAt) : "Not yet"}
                                <br />
                                <strong>Restock requested:</strong> {r.restock ? "Yes" : "No"}
                              </p>
                            </div>
                            <div>
                              <span className="eyebrow no-line tiny">Provider response</span>
                              <pre className="code-block" style={{ marginTop: 6, maxHeight: 220, overflow: "auto" }}>
                                {r.providerResponse ? JSON.stringify(r.providerResponse, null, 2) : "No provider response recorded."}
                              </pre>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </RefundRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function RefundRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
