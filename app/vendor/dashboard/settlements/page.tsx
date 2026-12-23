"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Settlement = {
  id: string;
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
};

type Payload = {
  totals: { eligibleMinor: number; pendingMinor: number; paidMinor: number };
  bank: { bankName: string; bankCode: string; accountName: string; accountLast4: string; hasAccount: boolean; paystackSubaccountCode: string | null };
  settlements: Settlement[];
};

const STATUS_LABEL: Record<string, string> = {
  pending_approval: "Awaiting approval",
  approved: "Approved — payout pending",
  processing: "Processing",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
};

function statusTone(status: string): string {
  if (status === "paid") return "success";
  if (status === "failed") return "danger";
  if (status === "pending_approval") return "warn";
  return badgeTone(status);
}

export default function VendorSettlementsPage() {
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<Payload>("/api/vendor/settlements"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load settlements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function request() {
    if (!data || data.totals.eligibleMinor <= 0) return;
    if (!window.confirm(`Request a settlement of ${formatMoney(data.totals.eligibleMinor)}? This will include every eligible paid order shown in your earnings.`)) return;
    setBusy(true);
    try {
      const res = await api<{ message: string }>("/api/vendor/settlements", { method: "POST", json: {} });
      toast(res.message || "Settlement requested.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not request a settlement.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading settlements…</div>;
  if (error || !data) {
    return (
      <div className="error-block">
        {error || "Could not load settlements."}{" "}
        <button type="button" className="btn-link" onClick={load}>Retry</button>
      </div>
    );
  }

  const t = data.totals;
  const bank = data.bank;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Payouts</span>
          <h1 className="serif">Settlements.</h1>
          <p className="muted small">Request a payout of eligible earnings, then follow each payout from approval to the transfer reference.</p>
        </div>
        <button type="button" className="btn btn-sm" onClick={request} disabled={busy || t.eligibleMinor <= 0}>
          {busy ? "Requesting…" : `Request settlement${t.eligibleMinor > 0 ? ` · ${formatMoney(t.eligibleMinor)}` : ""}`}
        </button>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Eligible to request</div>
          <strong className="stat-value">{formatMoney(t.eligibleMinor)}</strong>
          <div className="stat-sub">Paid orders with no open refund and not yet in a settlement</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">In progress</div>
          <strong className="stat-value">{formatMoney(t.pendingMinor)}</strong>
          <div className="stat-sub">Awaiting approval or payout</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Paid out</div>
          <strong className="stat-value">{formatMoney(t.paidMinor)}</strong>
          <div className="stat-sub">Settlements marked paid by ORVA</div>
        </div>
      </div>

      <div className="panel card-pad mb-2">
        <div className="panel-head">
          <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Payout account</h2>
          <Link href="/vendor/dashboard/earnings" className="btn btn-outline btn-sm">Earnings & payouts</Link>
        </div>
        {bank.hasAccount ? (
          <p className="small" style={{ margin: 0 }}>
            <strong>{bank.bankName}</strong> · {bank.accountName} · ending {bank.accountLast4}
            <br />
            <span className="muted tiny">Paystack subaccount: {bank.paystackSubaccountCode || "not set up yet"}</span>
          </p>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            No settlement bank details are on file yet. Add them under Store &amp; profile so ORVA can pay out approved settlements.
          </p>
        )}
        <p className="muted tiny" style={{ margin: "10px 0 0" }}>
          Customer payments on ORVA are split at checkout through Paystack: your share goes to your linked settlement account automatically when live payments are enabled. A settlement request here is an additional payout of eligible earnings, paid by bank transfer and recorded with a reference once ORVA has transferred it. Requests cannot be sent until you have at least one eligible paid order.
        </p>
      </div>

      {data.settlements.length === 0 ? (
        <div className="empty-state">
          <h3>No settlements yet</h3>
          <p>Once you have eligible paid earnings, request a settlement and it will appear here with its status and payout reference.</p>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Requested</th>
                <th className="num">Amount</th>
                <th>Status</th>
                <th>Payout reference / note</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {data.settlements.map((s) => (
                <tr key={s.id}>
                  <td className="small">{formatDateTime(s.createdAt)}</td>
                  <td className="num">{formatMoney(s.amountMinor)}</td>
                  <td>
                    <span className={`badge badge-${statusTone(s.status)}`}>{STATUS_LABEL[s.status] || s.status}</span>
                  </td>
                  <td className="small">
                    {s.reference ? <strong>{s.reference}</strong> : <span className="muted">—</span>}
                    {s.note ? <span className="muted tiny" style={{ display: "block" }}>{s.note}</span> : null}
                    {s.error ? <span style={{ color: "var(--danger)", display: "block" }} className="tiny">{s.error}</span> : null}
                  </td>
                  <td className="small">{formatDateTime(s.paidAt || s.failedAt || s.approvedAt || s.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
