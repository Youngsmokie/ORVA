"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, VENDOR_STATUS_LABEL, badgeTone } from "@/lib/shared";

type Overview = {
  payment: { mode: string; paystackMode: string };
  kpis: {
    grossPaidMinor: number;
    refundedMinor: number;
    netRevenueMinor: number;
    gross30Minor: number;
    net30Minor: number;
    paidOrders: number;
    paidOrders30: number;
    unpaidOrders: number;
    averageOrderMinor: number;
    orvaEarningsMinor: number;
    commissionMinor: number;
    vendorEarningsMinor: number;
    itemRevenueMinor: number;
    customersTotal: number;
    customersRegistered: number;
  };
  orderStatusCounts: Record<string, number>;
  salesSeries: { day: string; paid: number; orders: number; refunded: number }[];
  recentOrders: any[];
  topProducts: any[];
  topVendors: any[];
  vendors: { approved: number; pending: number; suspended: number; rejected: number; total: number };
  products: { published: number; pendingApproval: number; drafts: number; archived: number; lowStock: number };
  support: { open: number; awaitingHuman: number; aiActive: number; resolved: number };
  refunds: { status: string; count: number; amountMinor: number }[];
  pendingRefunds: number;
  recentPayments: any[];
  webhookFailures: number;
  recentAudit: any[];
};

export default function AdminDashboardPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<Overview>("/api/admin/overview"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 45000);
    return () => clearInterval(t);
  }, [load]);

  if (loading && !data) return <div className="loading-block"><span className="spinner" /> Loading dashboard…</div>;
  if (error && !data) {
    return (
      <div className="error-block">
        {error}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }
  if (!data) return null;
  const k = data.kpis;
  const peak = Math.max(1, ...data.salesSeries.map((d) => Math.max(d.paid, d.refunded)));
  const statuses = ["paid", "processing", "shipped", "delivered", "completed", "pending_payment", "payment_failed", "partially_refunded", "refunded", "cancelled"];
  const needsAttention: { label: string; count: number; href: string; tone: string }[] = [
    { label: "Orders awaiting payment", count: k.unpaidOrders, href: "/admin/orders?status=pending_payment", tone: "warn" },
    { label: "Products pending approval", count: data.products.pendingApproval, href: "/admin/products?approval=pending", tone: "warn" },
    { label: "Vendors awaiting review", count: data.vendors.pending, href: "/admin/vendors?status=pending", tone: "warn" },
    { label: "Low-stock products", count: data.products.lowStock, href: "/admin/products?stock=low", tone: "warn" },
    { label: "Support awaiting a human", count: data.support.awaitingHuman, href: "/admin/support", tone: "info" },
    { label: "Refunds in progress", count: data.pendingRefunds, href: "/admin/refunds", tone: "info" },
    { label: "Failed webhook events", count: data.webhookFailures, href: "/admin/payments", tone: "danger" },
  ].filter((x) => x.count > 0);

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Admin overview</span>
          <h1 className="serif">Good to see you.</h1>
          <p className="muted small">Live marketplace health — every figure below is computed from your database, not pre-set.</p>
        </div>
        <div className="flex gap-2 wrap">
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <Link href="/admin/products/new" className="btn btn-sm">
            + Add product
          </Link>
        </div>
      </div>

      {data.payment.mode === "mock" ? (
        <div className="notice warn mb-2 small">
          <strong>Mock payments are active.</strong> Paystack keys are not configured on this server, so checkouts use the local mock gateway and never move real money. Split allocations are recorded as <em>simulated</em>; no vendor payouts are made. Configure{" "}
          <code>PAYSTACK_SECRET_KEY</code> on the server to go live.{" "}
          <Link href="/admin/integrations/supabase" style={{ textDecoration: "underline" }}>
            Check integrations
          </Link>
        </div>
      ) : null}

      <div className="stat-grid mb-2">
        <div className="stat-card">
          <span className="stat-label">Gross paid</span>
          <strong className="stat-value">{formatMoney(k.grossPaidMinor)}</strong>
          <span className="stat-sub">{formatMoney(k.gross30Minor)} in the last 30 days · {k.paidOrders} paid orders</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Net revenue</span>
          <strong className="stat-value">{formatMoney(k.netRevenueMinor)}</strong>
          <span className="stat-sub">{formatMoney(k.refundedMinor)} refunded</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">ORVA earnings</span>
          <strong className="stat-value">{formatMoney(k.orvaEarningsMinor)}</strong>
          <span className="stat-sub">{formatMoney(k.commissionMinor)} commission on order items</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Vendor earnings</span>
          <strong className="stat-value">{formatMoney(k.vendorEarningsMinor)}</strong>
          <span className="stat-sub">Across all approved stores</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Average order</span>
          <strong className="stat-value">{formatMoney(k.averageOrderMinor)}</strong>
          <span className="stat-sub">{k.paidOrders30} paid in the last 30 days</span>
        </div>
      </div>

      {needsAttention.length > 0 ? (
        <div className="panel card-pad mb-2">
          <h2 className="serif" style={{ fontWeight: 500, margin: "0 0 10px" }}>
            Needs attention
          </h2>
          <div className="flex gap-2 wrap">
            {needsAttention.map((n) => (
              <Link key={n.label} href={n.href} className={`badge badge-${n.tone}`} style={{ padding: "8px 14px", fontSize: "0.8rem" }}>
                {n.label}: <strong>{n.count}</strong> →
              </Link>
            ))}
          </div>
        </div>
      ) : (
        <div className="notice success mb-2 small">Nothing needs attention right now — all queues are clear.</div>
      )}

      <div className="checkout-grid mb-2">
        <div>
          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Paid sales — last 14 days
              </h2>
              <span className="muted tiny">Net of refunds: {formatMoney(k.net30Minor)}</span>
            </div>
            {data.salesSeries.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                No paid orders in the last 14 days. The chart fills in as orders are paid.
              </p>
            ) : (
              <>
                <div className="chart-bars" role="img" aria-label="Daily paid sales for the last 14 days">
                  {data.salesSeries.map((d) => (
                    <div key={d.day} className="chart-col" title={`${d.day}: ${formatMoney(d.paid)} · ${d.orders} orders · ${formatMoney(d.refunded)} refunded`}>
                      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: "100%", width: "100%", justifyContent: "center" }}>
                        {d.refunded > 0 ? <div className="bar" style={{ height: `${Math.max(3, Math.round((d.refunded / peak) * 100))}%`, background: "var(--danger)", opacity: 0.55 }} /> : null}
                        <div className="bar" style={{ height: `${Math.max(3, Math.round((d.paid / peak) * 100))}%` }} />
                      </div>
                      <span className="bar-label">{d.day.slice(8)}</span>
                    </div>
                  ))}
                </div>
                <p className="muted tiny" style={{ margin: "8px 0 0" }}>
                  Navy = paid amount, muted red = refunded. Hover a bar for the exact figures.
                </p>
              </>
            )}
          </section>

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Recent orders
              </h2>
              <Link href="/admin/orders" className="btn-link small">
                View all orders
              </Link>
            </div>
            {data.recentOrders.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                No orders yet. Orders appear here the moment a shopper checks out.
              </p>
            ) : (
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Status</th>
                      <th>Payment</th>
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <Link href={`/admin/orders/${o.id}`} style={{ textDecoration: "underline", fontWeight: 600 }}>
                            {o.orderNumber}
                          </Link>
                          <span className="muted tiny" style={{ display: "block" }}>{formatDate(o.placedAt)} · {o.itemCount} item{o.itemCount === 1 ? "" : "s"}</span>
                        </td>
                        <td>
                          {o.customerName}
                          <span className="muted tiny" style={{ display: "block" }}>{o.email}</span>
                        </td>
                        <td>
                          <span className={`badge badge-${badgeTone(o.status)}`}>{ORDER_STATUS_LABEL[o.status as keyof typeof ORDER_STATUS_LABEL] || o.status}</span>
                        </td>
                        <td>
                          <span className={`badge badge-${badgeTone(o.paymentStatus)}`}>{PAYMENT_STATUS_LABEL[o.paymentStatus as keyof typeof PAYMENT_STATUS_LABEL] || o.paymentStatus}</span>
                        </td>
                        <td className="num">{formatMoney(o.totalMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel card-pad">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Best-selling products
              </h2>
              <Link href="/admin/products" className="btn-link small">
                All products
              </Link>
            </div>
            {data.topProducts.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No products yet.</p>
            ) : (
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">Sold</th>
                      <th className="num">Stock</th>
                      <th className="num">Paid revenue</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topProducts.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 36, height: 36, borderRadius: 8, objectFit: "cover", flex: "0 0 36px" }} />
                            <Link href={`/admin/products/${p.id}`} style={{ textDecoration: "underline" }}>
                              {p.name}
                            </Link>
                          </div>
                        </td>
                        <td className="num">{p.soldCount}</td>
                        <td className="num">
                          <span className={`badge badge-${p.stockQuantity === 0 ? "danger" : p.stockQuantity <= 5 ? "warn" : "success"}`}>{p.stockQuantity}</span>
                        </td>
                        <td className="num">{formatMoney(p.revenueMinor)}</td>
                        <td>
                          <span className={`badge badge-${p.status === "published" && p.approvalStatus === "approved" ? "success" : badgeTone(p.approvalStatus)}`}>
                            {p.status === "published" && p.approvalStatus === "approved" ? "Live" : p.status === "published" ? p.approvalStatus : p.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Orders by status
              </h2>
              <Link href="/admin/orders" className="btn-link small">
                Open
              </Link>
            </div>
            {statuses.filter((s) => data.orderStatusCounts[s]).length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No orders yet.</p>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {statuses
                  .filter((s) => data.orderStatusCounts[s])
                  .map((s) => (
                    <Link key={s} href={`/admin/orders?status=${s}`} className="flex between items-center small" style={{ gap: 10 }}>
                      <span className={`badge badge-${badgeTone(s)}`}>{ORDER_STATUS_LABEL[s as keyof typeof ORDER_STATUS_LABEL] || s}</span>
                      <strong>{data.orderStatusCounts[s]}</strong>
                    </Link>
                  ))}
              </div>
            )}
          </section>

          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Marketplace
            </h2>
            <div className="stack" style={{ gap: 8 }}>
              <Link href="/admin/vendors" className="flex between small">
                <span>Vendors</span>
                <strong>{data.vendors.total}</strong>
              </Link>
              <div className="flex between small muted">
                <span>· Approved / pending / suspended</span>
                <span>{data.vendors.approved} / {data.vendors.pending} / {data.vendors.suspended}</span>
              </div>
              <Link href="/admin/products" className="flex between small">
                <span>Products live</span>
                <strong>{data.products.published}</strong>
              </Link>
              <div className="flex between small muted">
                <span>· Pending / drafts / archived</span>
                <span>{data.products.pendingApproval} / {data.products.drafts} / {data.products.archived}</span>
              </div>
              <Link href="/admin/customers" className="flex between small">
                <span>Customers</span>
                <strong>{k.customersTotal}</strong>
              </Link>
              <div className="flex between small muted">
                <span>· Registered accounts</span>
                <span>{k.customersRegistered}</span>
              </div>
              <Link href="/admin/support" className="flex between small">
                <span>Open support conversations</span>
                <strong>{data.support.open}</strong>
              </Link>
              <div className="flex between small muted">
                <span>· Awaiting a human / AI active</span>
                <span>{data.support.awaitingHuman} / {data.support.aiActive}</span>
              </div>
            </div>
          </section>

          <section className="card summary-card mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Top vendors
              </h2>
              <Link href="/admin/vendors" className="btn-link small">
                All
              </Link>
            </div>
            {data.topVendors.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No vendors yet.</p>
            ) : (
              data.topVendors.slice(0, 5).map((v) => (
                <div key={v.id} className="flex between items-center" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <Link href={`/admin/vendors/${v.id}`} className="small strong" style={{ textDecoration: "underline" }}>
                      {v.name}
                    </Link>
                    <span className="muted tiny" style={{ display: "block" }}>
                      {v.orders} orders · {VENDOR_STATUS_LABEL[v.status] || v.status}
                    </span>
                  </div>
                  <strong className="small nowrap">{formatMoney(v.revenueMinor)}</strong>
                </div>
              ))
            )}
          </section>

          <section className="card summary-card mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Recent payments
              </h2>
              <Link href="/admin/payments" className="btn-link small">
                Ledger
              </Link>
            </div>
            {data.recentPayments.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No payments recorded yet.</p>
            ) : (
              data.recentPayments.slice(0, 5).map((p) => (
                <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="flex between items-center gap-2">
                    <Link href={`/admin/orders/${p.orderId}`} className="small strong" style={{ textDecoration: "underline" }}>
                      {p.orderNumber}
                    </Link>
                    <span className="small">{formatMoney(p.amountMinor)}</span>
                  </div>
                  <div className="flex between items-center gap-2">
                    <span className="muted tiny" style={{ wordBreak: "break-all" }}>{p.reference}</span>
                    <span className={`badge badge-${p.status === "success" ? "success" : p.status === "failed" ? "danger" : "warn"}`}>{p.status}</span>
                  </div>
                  <span className="muted tiny">{p.mode === "live" || p.mode === "test" ? (p.splitApplied ? `Split applied (${p.splitType || "dynamic"})` : "Split not applied") : p.mode === "mock" ? "Mock payment — simulated split" : p.provider}</span>
                </div>
              ))
            )}
          </section>

          <section className="card summary-card">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Recent staff activity
              </h2>
              <Link href="/admin/audit" className="btn-link small">
                Audit log
              </Link>
            </div>
            {data.recentAudit.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No admin activity recorded yet.</p>
            ) : (
              data.recentAudit.slice(0, 6).map((a) => (
                <div key={a.id} style={{ padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
                  <strong className="small">{a.action}</strong>
                  <span className="muted tiny" style={{ display: "block" }}>
                    {a.actorEmail || a.actorType} · {formatDateTime(a.createdAt)}
                  </span>
                </div>
              ))
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
