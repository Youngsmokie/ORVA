"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Alloc = { vendorId: string | null; vendorName: string; amountMinor: number; commissionMinor: number; orvaEarnMinor: number; status: string; subaccountCode: string | null; isMock: boolean };
type P = {
  id: string; reference: string; orderId: string; orderNumber: string; orderPaymentStatus: string; provider: string; mode: string; status: string;
  amountMinor: number; currency: string; channel: string | null; feesMinor: number | null; gatewayResponse: string | null; failureReason: string | null;
  splitType: string | null; splitApplied: boolean; paystackTransactionId: string | null; paidAt: string | null; createdAt: string;
  customerName: string; customerEmail: string; allocations: Alloc[];
};
type Payload = {
  config: { mode: string; paystackMode: string; mockAllowed: boolean };
  payments: P[];
  summary: { status: string; provider: string; count: number; amountMinor: number }[];
  refunds: { status: string; count: number; amountMinor: number }[];
  webhooks: { id: string; eventType: string; status: string; error: string | null; orderId: string | null; processedAt: string | null; createdAt: string }[];
};

const STATUS_TABS = [
  { k: "", label: "All" },
  { k: "success", label: "Successful" },
  { k: "pending", label: "Pending" },
  { k: "failed", label: "Failed" },
  { k: "abandoned", label: "Abandoned" },
  { k: "reversed", label: "Reversed" },
];
const MODE_TABS = [
  { k: "", label: "Any mode" },
  { k: "live", label: "Live (Paystack)" },
  { k: "test", label: "Paystack test" },
  { k: "mock", label: "Mock" },
  { k: "seed", label: "Seeded demo" },
];

export default function AdminPaymentsPage() {
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");
  const [provider, setProvider] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (status) sp.set("status", status);
      if (mode) sp.set("mode", mode);
      if (provider) sp.set("provider", provider);
      if (search) sp.set("q", search);
      setData(await api<Payload>(`/api/admin/payments${sp.toString() ? `?${sp}` : ""}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the payment ledger.");
    } finally {
      setLoading(false);
    }
  }, [status, mode, provider, search]);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setCanManage(r.admin ? ["super_admin", "admin"].includes(r.admin.role) : false))
      .catch(() => setCanManage(false));
  }, [load]);

  const totals = useMemo(() => {
    const t: Record<string, { count: number; amount: number }> = {};
    for (const s of data?.summary || []) {
      if (!t[s.status]) t[s.status] = { count: 0, amount: 0 };
      t[s.status].count += s.count;
      t[s.status].amount += s.amountMinor;
    }
    return t;
  }, [data]);

  const byProvider = useMemo(() => {
    const t: Record<string, { count: number; amount: number }> = {};
    for (const s of data?.summary || []) {
      if (!t[s.provider]) t[s.provider] = { count: 0, amount: 0 };
      t[s.provider].count += s.count;
      t[s.provider].amount += s.amountMinor;
    }
    return t;
  }, [data]);

  async function verify(reference: string) {
    setBusy(reference);
    try {
      const res = await api<{ result: { status: string; message?: string; alreadyProcessed?: boolean } }>("/api/admin/payments", { method: "POST", json: { action: "verify", reference } });
      const r = res.result;
      toast(`Verification: ${r.status}${r.message ? ` — ${r.message}` : ""}${r.alreadyProcessed ? " (already processed; no duplicate effect)" : ""}`, r.status === "success" ? "success" : "info");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not verify that payment.", "error");
    } finally {
      setBusy(null);
    }
  }

  const cfg = data?.config;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Finance</span>
          <h1 className="serif">Payments &amp; splits.</h1>
          <p className="muted small">Every Paystack transaction and mock payment attempt, with the server-side verification status and vendor split allocations.</p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {cfg ? (
        cfg.mode === "mock" ? (
          <div className="notice warn mb-2 small">
            <strong>Paystack is not configured — mock gateway active.</strong> No real money moves and vendor split allocations are recorded as <em>simulated</em>. Set <code>PAYSTACK_SECRET_KEY</code> (and the webhook secret) on the server to accept live payments.
          </div>
        ) : (
          <div className="notice success mb-2 small">
            <strong>Paystack configured ({cfg.paystackMode} mode).</strong> Verification is always performed server-side. Vendor splits are created as dynamic splits per transaction; the <em>split applied</em> column reflects what Paystack confirmed — never assumed.
          </div>
        )
      ) : null}

      {data ? (
        <div className="stat-grid mb-2">
          <div className="stat-card">
            <span className="stat-label">Successful</span>
            <strong className="stat-value">{formatMoney(totals.success?.amount || 0)}</strong>
            <span className="stat-sub">{totals.success?.count || 0} transactions</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Pending</span>
            <strong className="stat-value">{formatMoney(totals.pending?.amount || 0)}</strong>
            <span className="stat-sub">{totals.pending?.count || 0} awaiting payment</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Failed / abandoned</span>
            <strong className="stat-value">{formatMoney((totals.failed?.amount || 0) + (totals.abandoned?.amount || 0))}</strong>
            <span className="stat-sub">{(totals.failed?.count || 0) + (totals.abandoned?.count || 0)} attempts</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Reversed</span>
            <strong className="stat-value">{formatMoney(totals.reversed?.amount || 0)}</strong>
            <span className="stat-sub">{totals.reversed?.count || 0} transactions</span>
          </div>
        </div>
      ) : null}

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Payment status">
          {STATUS_TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={status === t.k} className={`chip ${status === t.k ? "active" : ""}`} onClick={() => setStatus(t.k)}>
              {t.label}
            </button>
          ))}
        </div>
        <form
          className="input-group"
          style={{ maxWidth: 320 }}
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <input className="input" placeholder="Reference, order or customer email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search payments" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>
      <div className="flex gap-2 wrap items-center mb-2">
        <select className="select" style={{ maxWidth: 190, padding: "7px 12px", fontSize: "0.84rem" }} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Filter by mode">
          {MODE_TABS.map((m) => (
            <option key={m.k} value={m.k}>
              {m.label}
            </option>
          ))}
        </select>
        <select className="select" style={{ maxWidth: 190, padding: "7px 12px", fontSize: "0.84rem" }} value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Filter by provider">
          <option value="">Any provider</option>
          <option value="paystack">Paystack</option>
          <option value="mock">Mock gateway</option>
          <option value="seed">Seeded demo data</option>
        </select>
        {search || status || mode || provider ? (
          <button type="button" className="btn-link small" onClick={() => { setQ(""); setSearch(""); setStatus(""); setMode(""); setProvider(""); }}>
            Clear filters
          </button>
        ) : null}
        {data ? (
          <span className="muted tiny">
            {Object.entries(byProvider).map(([p, v]) => `${p}: ${v.count}`).join(" · ")}
          </span>
        ) : null}
      </div>

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading payments…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : !data || data.payments.length === 0 ? (
        <div className="empty-state">
          <h3>No payments found</h3>
          <p>No payment records match this view. Payments appear here when a shopper starts checkout.</p>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Reference / order</th>
                <th>Customer</th>
                <th>Provider / mode</th>
                <th>Status</th>
                <th>Split</th>
                <th className="num">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => {
                const open = expanded === p.id;
                const mockLike = p.mode === "mock" || p.mode === "seed" || p.provider !== "paystack";
                return (
                  <FragmentRow key={p.id}>
                    <tr>
                      <td>
                        <strong className="small" style={{ wordBreak: "break-all" }}>{p.reference}</strong>
                        <span className="muted tiny" style={{ display: "block" }}>
                          <Link href={`/admin/orders/${p.orderId}`} style={{ textDecoration: "underline" }}>
                            {p.orderNumber}
                          </Link>{" "}
                          · {formatDateTime(p.createdAt)}
                        </span>
                      </td>
                      <td className="small">
                        {p.customerName || "Customer"}
                        <span className="muted tiny" style={{ display: "block" }}>{p.customerEmail}</span>
                      </td>
                      <td className="small">
                        <span className="badge badge-muted">{p.provider}</span> <span className="muted tiny">{p.mode}</span>
                        <span className="muted tiny" style={{ display: "block" }}>{p.channel || "—"}{p.paidAt ? ` · paid ${formatDateTime(p.paidAt)}` : ""}</span>
                      </td>
                      <td>
                        <span className={`badge badge-${p.status === "success" ? "success" : p.status === "failed" ? "danger" : p.status === "pending" ? "warn" : "muted"}`}>{p.status}</span>
                        {p.failureReason ? <span className="tiny" style={{ display: "block", color: "var(--danger)", maxWidth: 200 }}>{p.failureReason}</span> : null}
                      </td>
                      <td className="small">
                        {mockLike ? (
                          <span className="badge badge-muted" title="No real split was created because this payment did not go through live Paystack">
                            {p.provider === "seed" ? "seeded" : "simulated"} — not applied
                          </span>
                        ) : p.splitApplied ? (
                          <span className="badge badge-success">applied · {p.splitType || "dynamic"}</span>
                        ) : (
                          <span className="badge badge-warn">not applied</span>
                        )}
                        {p.allocations.length > 0 ? (
                          <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>
                            {p.allocations.length} allocation{p.allocations.length === 1 ? "" : "s"}
                          </span>
                        ) : null}
                      </td>
                      <td className="num nowrap">
                        <strong>{formatMoney(p.amountMinor)}</strong>
                        {p.feesMinor !== null ? <span className="muted tiny" style={{ display: "block" }}>fees {formatMoney(p.feesMinor)}</span> : null}
                      </td>
                      <td className="right nowrap">
                        <div className="flex gap-1" style={{ justifyContent: "flex-end" }}>
                          {canManage && !mockLike ? (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => verify(p.reference)} disabled={busy === p.reference}>
                              {busy === p.reference ? "Verifying…" : "Verify"}
                            </button>
                          ) : null}
                          {p.allocations.length > 0 || p.gatewayResponse || p.paystackTransactionId ? (
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExpanded(open ? null : p.id)} aria-expanded={open}>
                              {open ? "Hide" : "Details"}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    {open ? (
                      <tr>
                        <td colSpan={7} style={{ background: "var(--cream-2)" }}>
                          <div className="grid-2">
                            <div>
                              <span className="eyebrow no-line tiny">Gateway details</span>
                              <p className="small" style={{ margin: "4px 0 0" }}>
                                <strong>Gateway response:</strong> {p.gatewayResponse || "—"}
                                <br />
                                <strong>Paystack transaction id:</strong> {p.paystackTransactionId || "—"}
                                <br />
                                <strong>Order payment status:</strong> {p.orderPaymentStatus}
                                <br />
                                <strong>Currency:</strong> {p.currency}
                              </p>
                            </div>
                            <div>
                              <span className="eyebrow no-line tiny">Split allocations</span>
                              {p.allocations.length === 0 ? (
                                <p className="muted small" style={{ margin: "4px 0 0" }}>No allocations recorded for this payment.</p>
                              ) : (
                                <div className="table-wrap mt-2" style={{ background: "#fff" }}>
                                  <table className="table">
                                    <thead>
                                      <tr>
                                        <th>Recipient</th>
                                        <th>Subaccount</th>
                                        <th>Status</th>
                                        <th className="num">Vendor share</th>
                                        <th className="num">Commission</th>
                                        <th className="num">ORVA earn</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {p.allocations.map((a, i) => (
                                        <tr key={i}>
                                          <td className="small">{a.vendorName}</td>
                                          <td className="tiny" style={{ wordBreak: "break-all" }}>
                                            {a.subaccountCode || "—"} {a.isMock ? <span className="badge badge-muted">mock</span> : null}
                                          </td>
                                          <td>
                                            <span className={`badge badge-${a.status === "settled" || a.status === "paid" ? "success" : a.status === "reversed" ? "muted" : "warn"}`}>{a.status}</span>
                                          </td>
                                          <td className="num small">{formatMoney(a.amountMinor)}</td>
                                          <td className="num small">{formatMoney(a.commissionMinor)}</td>
                                          <td className="num small">{formatMoney(a.orvaEarnMinor)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </FragmentRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="checkout-grid mt-3">
        <section className="panel card-pad">
          <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
            Recent webhook events
          </h2>
          <p className="muted small">Paystack signs every webhook with HMAC-SHA512 using your webhook secret. Events are stored once and de-duplicated by event id.</p>
          {!data || data.webhooks.length === 0 ? (
            <p className="muted small" style={{ marginBottom: 0 }}>No webhook events received yet. In live mode, configure Paystack to POST to <code>/api/payments/webhook</code>.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Status</th>
                    <th>Received</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.webhooks.map((w) => (
                    <tr key={w.id}>
                      <td className="small">
                        {w.eventType}
                        {w.orderId ? (
                          <>
                            {" "}
                            · <Link href={`/admin/orders/${w.orderId}`} style={{ textDecoration: "underline" }}>order</Link>
                          </>
                        ) : null}
                      </td>
                      <td>
                        <span className={`badge badge-${w.status === "processed" ? "success" : w.status === "failed" ? "danger" : "warn"}`}>{w.status}</span>
                      </td>
                      <td className="small muted">{formatDateTime(w.createdAt)}</td>
                      <td className="tiny" style={{ color: "var(--danger)" }}>{w.error || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside>
          <section className="card summary-card">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Refunds summary
            </h2>
            {!data || data.refunds.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No refunds recorded.</p>
            ) : (
              data.refunds.map((r) => (
                <div key={r.status} className="flex between items-center small" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                  <span className="badge badge-muted">{String(r.status).replace("_", " ")}</span>
                  <span>
                    {r.count} · <strong>{formatMoney(r.amountMinor)}</strong>
                  </span>
                </div>
              ))
            )}
            <Link href="/admin/refunds" className="btn btn-outline btn-sm btn-block mt-2">
              Manage refunds
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
