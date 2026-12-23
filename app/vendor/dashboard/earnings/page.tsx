"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate } from "@/lib/shared";

type Dash = {
  stats: { earnings: number; revenueGross: number; commission: number; paidOrders: number; paidOrders30d: number; earnings30d: number; pendingOrders: number; completedOrders: number; totalProducts: number; pendingReview: number };
  subaccount: any;
  payouts: { id: string; amountMinor: number; status: string; createdAt: string; orderNumber: string; reference: string; paymentStatus: string }[];
};

export default function VendorEarningsPage() {
  const [data, setData] = useState<Dash | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<Dash>("/api/vendor/dashboard"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function refreshAccount() {
    setBusy(true);
    try {
      const res = await api<{ message: string }>("/api/vendor/subaccount", { method: "POST", json: {} });
      window.alert(res.message || "Payout account refreshed.");
      await load();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not refresh payout account.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading earnings…</div>;
  if (error || !data) {
    return (
      <div className="error-block">
        {error || "Could not load earnings."}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }
  const s = data.stats;
  const sub = data.subaccount;
  const paidOut = data.payouts.filter((p) => p.paymentStatus === "paid").length;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Money</span>
          <h1 className="serif">Earnings &amp; payouts.</h1>
          <p className="muted small">Transparent numbers from your real orders. Commission is deducted at the order level; your share is routed through Paystack.</p>
        </div>
        <Link href="/vendor/dashboard/store" className="btn btn-outline btn-sm">
          Settlement settings
        </Link>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">Gross sales</span>
          <strong className="stat-value">{formatMoney(s.revenueGross)}</strong>
          <span className="stat-sub">Paid, unrefunded items</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">ORVA commission</span>
          <strong className="stat-value">{formatMoney(s.commission)}</strong>
          <span className="stat-sub">Marketplace fee</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Your net earnings</span>
          <strong className="stat-value">{formatMoney(s.earnings)}</strong>
          <span className="stat-sub">{formatMoney(s.earnings30d)} in last 30 days</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Settled via Paystack</span>
          <strong className="stat-value">{paidOut}</strong>
          <span className="stat-sub">{data.payouts.length} payout records</span>
        </div>
      </div>

      <div className="panel card-pad mt-3 mb-2">
        <div className="panel-head">
          <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
            Payout account
          </h2>
          <button type="button" className="btn btn-outline btn-sm" onClick={refreshAccount} disabled={busy}>
            {busy ? "Checking…" : sub ? "Refresh with Paystack" : "Set up payout account"}
          </button>
        </div>
        {sub ? (
          <div className="grid-2">
            <div>
              <span className="eyebrow no-line tiny">Paystack subaccount</span>
              <p className="strong" style={{ margin: "4px 0", wordBreak: "break-all" }}>{sub.code}</p>
            </div>
            <div>
              <span className="eyebrow no-line tiny">Status</span>
              <p style={{ margin: "4px 0" }}>
                <span className={`badge badge-${sub.isMock ? "muted" : sub.status === "active" && sub.isVerified ? "success" : "warn"}`}>
                  {sub.isMock ? "Mock mode — no real payouts" : sub.status === "active" && sub.isVerified ? "Verified & active" : sub.status || "Pending verification"}
                </span>
              </p>
            </div>
            <div>
              <span className="eyebrow no-line tiny">Settlement bank</span>
              <p className="small" style={{ margin: "4px 0" }}>
                {sub.bankName || "—"}{sub.accountLast4 ? ` · account ending ${sub.accountLast4}` : ""}
              </p>
            </div>
            <div>
              <span className="eyebrow no-line tiny">Vendor share per order</span>
              <p className="small" style={{ margin: "4px 0" }}>
                {sub.percentage !== undefined ? `${100 - Number(sub.percentage)}% (ORVA keeps ${sub.percentage}%)` : "Commission shown per order"}
              </p>
            </div>
            {sub.lastError ? (
              <div style={{ gridColumn: "1 / -1" }}>
                <p className="notice warn small" style={{ marginBottom: 0 }}>Last provider message: {sub.lastError}</p>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="muted small" style={{ marginBottom: 0 }}>
            No payout account exists yet. Make sure your settlement bank details are saved in{" "}
            <Link href="/vendor/dashboard/store" style={{ textDecoration: "underline" }}>
              Store &amp; profile
            </Link>
            , then click &ldquo;Set up payout account&rdquo;. Once verified, Paystack routes your share of each paid order directly to your settlement account.
          </p>
        )}
      </div>

      <div className="panel card-pad">
        <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
          Payout records
        </h2>
        <p className="muted small">Every paid order generates commission and allocation records. Payout records below track settlement and reconciliation.</p>
        {data.payouts.length === 0 ? (
          <div className="empty-state" style={{ padding: "28px 16px" }}>
            <h3>No payouts yet</h3>
            <p>Once you have paid orders and your payout account is active, settlement records will appear here.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Payment ref</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.payouts.map((p) => (
                  <tr key={p.id}>
                    <td className="strong">{p.orderNumber}</td>
                    <td className="tiny muted" style={{ wordBreak: "break-all" }}>{p.reference}</td>
                    <td>{formatDate(p.createdAt)}</td>
                    <td>
                      <span className={`badge badge-${p.paymentStatus === "paid" ? "success" : p.paymentStatus === "pending" ? "warn" : "muted"}`}>{p.status}</span>
                    </td>
                    <td className="num">{formatMoney(p.amountMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
