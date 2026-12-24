"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from "@/lib/shared";

type Report = {
  range: string;
  rangeDays: number | null;
  generatedAt: string;
  summary: {
    paidOrders: number;
    grossPaidMinor: number;
    refundedMinor: number;
    netMinor: number;
    averageOrderMinor: number;
    itemRevenueMinor: number;
    commissionMinor: number;
    vendorEarnMinor: number;
    orvaEarnMinor: number;
    unpaidOrders: number;
    inProgressOrders: number;
    deliveredOrders: number;
    completedOrders: number;
    customersTotal: number;
    customersNew: number;
    customersRegistered: number;
  };
  daily: { day: string; paidMinor: number; refundedMinor: number; orders: number }[];
  orderStatus: { status: string; count: number; valueMinor: number }[];
  payments: { provider: string; mode: string; status: string; count: number; amountMinor: number }[];
  topProducts: { productId: string | null; name: string; slug: string | null; units: number; revenueMinor: number; commissionMinor: number; vendorEarnMinor: number; orvaEarnMinor: number }[];
  vendors: { id: string; name: string; status: string; revenueMinor: number; commissionMinor: number; vendorEarnMinor: number; orders: number }[];
  refunds: { status: string; count: number; amountMinor: number }[];
  deliveries: { status: string; deliveryType: string; count: number }[];
  settlements: { status: string; count: number; amountMinor: number }[];
  inventory: { published: number; drafts: number; archived: number; pendingApproval: number; outOfStock: number; lowStock: number; lowStockItems: { id: string; name: string; slug: string; stockQuantity: number; lowStockThreshold: number }[] };
};

const RANGES = [
  { k: "7", label: "7 days" },
  { k: "30", label: "30 days" },
  { k: "90", label: "90 days" },
  { k: "365", label: "12 months" },
  { k: "all", label: "All time" },
];

const DELIVERY_LABEL: Record<string, string> = {
  unassigned: "Unassigned",
  assigned: "Rider assigned",
  picked_up: "Picked up",
  in_transit: "In transit",
  delivered: "Delivered",
  failed: "Failed",
  cancelled: "Cancelled",
};

const SETTLEMENT_LABEL: Record<string, string> = {
  pending_approval: "Awaiting approval",
  approved: "Approved",
  processing: "Processing",
  paid: "Paid",
  failed: "Failed",
  cancelled: "Cancelled",
};

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = [headers.map(csvCell).join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function moneyCsv(minor: number): string {
  return (minor / 100).toFixed(2);
}

export default function AdminReportsPage() {
  const [range, setRange] = useState("30");
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (selected: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<Report>(`/api/admin/reports?range=${encodeURIComponent(selected)}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(range);
  }, [load, range]);

  const paymentTotals = useMemo(() => {
    const map: Record<string, { count: number; amountMinor: number }> = {};
    for (const p of data?.payments || []) {
      const key = `${p.provider === "mock" ? "Mock (local)" : "Paystack"} · ${p.mode || "—"}`;
      if (!map[key]) map[key] = { count: 0, amountMinor: 0 };
      map[key].count += p.count;
      map[key].amountMinor += p.amountMinor;
    }
    return Object.entries(map).map(([label, v]) => ({ label, ...v })).sort((a, b) => b.amountMinor - a.amountMinor);
  }, [data]);

  const maxDaily = useMemo(() => Math.max(1, ...(data?.daily || []).map((d) => d.paidMinor)), [data]);

  const s = data?.summary;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Finance</span>
          <h1 className="serif">Reports.</h1>
          <p className="muted small">
            Live sales, vendor, payment, refund and fulfilment aggregates from your database for the selected period. Nothing on this page moves money or changes records.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => load(range)} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="chips mb-2" role="tablist" aria-label="Report period">
        {RANGES.map((r) => (
          <button key={r.k} type="button" role="tab" aria-selected={range === r.k} className={`chip ${range === r.k ? "active" : ""}`} onClick={() => setRange(r.k)}>
            {r.label}
          </button>
        ))}
      </div>

      {error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={() => load(range)}>
            Retry
          </button>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="loading-block">
          <span className="spinner" /> Building report…
        </div>
      ) : data && s ? (
        <>
          <p className="muted tiny" style={{ marginTop: 0 }}>
            Period: {data.range === "all" ? "all time" : `last ${data.rangeDays} days`} · generated {formatDateTime(data.generatedAt)}
          </p>

          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">Gross paid</div>
              <strong className="stat-value">{formatMoney(s.grossPaidMinor)}</strong>
              <div className="stat-sub">{s.paidOrders} paid order{s.paidOrders === 1 ? "" : "s"} · {formatMoney(s.averageOrderMinor)} average</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Net after refunds</div>
              <strong className="stat-value">{formatMoney(s.netMinor)}</strong>
              <div className="stat-sub">{formatMoney(s.refundedMinor)} refunded</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">ORVA earnings</div>
              <strong className="stat-value">{formatMoney(s.orvaEarnMinor)}</strong>
              <div className="stat-sub">Commission {formatMoney(s.commissionMinor)} · vendor share {formatMoney(s.vendorEarnMinor)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Customers</div>
              <strong className="stat-value">{s.customersNew}</strong>
              <div className="stat-sub">{s.customersRegistered} registered of {s.customersTotal} total · new in period</div>
            </div>
          </div>

          <div className="grid-2-1 mb-2">
            <section className="panel card-pad">
              <div className="panel-head">
                <div>
                  <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Sales by day</h2>
                  <span className="muted tiny">Paid orders grouped by payment date (UTC).</span>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  disabled={data.daily.length === 0}
                  onClick={() =>
                    downloadCsv(
                      `orva-sales-${data.range}.csv`,
                      ["Day", "Orders", "Gross paid", "Refunded", "Net"],
                      data.daily.map((d) => [d.day, d.orders, moneyCsv(d.paidMinor), moneyCsv(d.refundedMinor), moneyCsv(d.paidMinor - d.refundedMinor)]),
                    )
                  }
                >
                  Export CSV
                </button>
              </div>
              {data.daily.length === 0 ? (
                <div className="empty-state" style={{ padding: "26px 12px" }}>
                  <h3>No paid orders in this period</h3>
                  <p>Sales appear here as soon as an order is paid.</p>
                </div>
              ) : (
                <div className="table-wrap" style={{ maxHeight: 360, overflowY: "auto" }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Day</th>
                        <th className="num">Orders</th>
                        <th className="num">Gross paid</th>
                        <th className="num">Refunded</th>
                        <th style={{ width: "30%" }}>Share</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.daily.map((d) => (
                        <tr key={d.day}>
                          <td className="small">{d.day}</td>
                          <td className="num">{d.orders}</td>
                          <td className="num">{formatMoney(d.paidMinor)}</td>
                          <td className="num">{formatMoney(d.refundedMinor)}</td>
                          <td>
                            <div style={{ height: 8, background: "var(--cream-2)", borderRadius: 99, overflow: "hidden" }} aria-hidden="true">
                              <div style={{ height: "100%", width: `${Math.max(2, Math.round((d.paidMinor / maxDaily) * 100))}%`, background: "var(--navy)" }} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <div>
              <section className="panel card-pad mb-2">
                <div className="panel-head">
                  <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Orders by status</h2>
                </div>
                {data.orderStatus.length === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>No orders in this period.</p>
                ) : (
                  <table className="table">
                    <tbody>
                      {data.orderStatus.map((o) => (
                        <tr key={o.status}>
                          <td className="small">{ORDER_STATUS_LABEL[o.status] || o.status.replace(/_/g, " ")}</td>
                          <td className="num small">{o.count}</td>
                          <td className="num small">{formatMoney(o.valueMinor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              <section className="panel card-pad">
                <div className="panel-head">
                  <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Payment mix</h2>
                </div>
                {paymentTotals.length === 0 ? (
                  <p className="muted small" style={{ margin: 0 }}>No payment attempts in this period.</p>
                ) : (
                  <table className="table">
                    <tbody>
                      {paymentTotals.map((p) => (
                        <tr key={p.label}>
                          <td className="small">{p.label}</td>
                          <td className="num small">{p.count}</td>
                          <td className="num small">{formatMoney(p.amountMinor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="muted tiny" style={{ marginBottom: 0 }}>
                  Mock payments are local simulations and move no real money. Live Paystack attempts are grouped by provider and mode.
                </p>
              </section>
            </div>
          </div>

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Top products</h2>
                <span className="muted tiny">Paid, non-refunded orders in the selected period.</span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                disabled={data.topProducts.length === 0}
                onClick={() =>
                  downloadCsv(
                    `orva-top-products-${data.range}.csv`,
                    ["Product", "Units", "Revenue", "Commission", "Vendor share", "ORVA share"],
                    data.topProducts.map((p) => [p.name, p.units, moneyCsv(p.revenueMinor), moneyCsv(p.commissionMinor), moneyCsv(p.vendorEarnMinor), moneyCsv(p.orvaEarnMinor)]),
                  )
                }
              >
                Export CSV
              </button>
            </div>
            {data.topProducts.length === 0 ? (
              <div className="empty-state" style={{ padding: "26px 12px" }}>
                <h3>No product sales in this period</h3>
                <p>Product performance appears once orders are paid.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">Units</th>
                      <th className="num">Revenue</th>
                      <th className="num">Commission</th>
                      <th className="num">Vendor share</th>
                      <th className="num">ORVA share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topProducts.map((p) => (
                      <tr key={p.productId || p.name}>
                        <td className="small">
                          {p.slug ? (
                            <Link href={`/product/${p.slug}`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                              {p.name}
                            </Link>
                          ) : (
                            <span style={{ fontWeight: 600 }}>{p.name}</span>
                          )}
                        </td>
                        <td className="num">{p.units}</td>
                        <td className="num">{formatMoney(p.revenueMinor)}</td>
                        <td className="num">{formatMoney(p.commissionMinor)}</td>
                        <td className="num">{formatMoney(p.vendorEarnMinor)}</td>
                        <td className="num">{formatMoney(p.orvaEarnMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <div>
                <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Vendor performance</h2>
                <span className="muted tiny">Revenue and split of paid, non-refunded orders in the selected period.</span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                disabled={data.vendors.length === 0}
                onClick={() =>
                  downloadCsv(
                    `orva-vendors-${data.range}.csv`,
                    ["Vendor", "Status", "Orders", "Revenue", "Commission", "Vendor share"],
                    data.vendors.map((v) => [v.name, v.status, v.orders, moneyCsv(v.revenueMinor), moneyCsv(v.commissionMinor), moneyCsv(v.vendorEarnMinor)]),
                  )
                }
              >
                Export CSV
              </button>
            </div>
            {data.vendors.length === 0 ? (
              <div className="empty-state" style={{ padding: "26px 12px" }}>
                <h3>No vendor sales in this period</h3>
                <p>Vendor totals appear here once their products are paid for.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Vendor</th>
                      <th className="num">Orders</th>
                      <th className="num">Revenue</th>
                      <th className="num">Commission</th>
                      <th className="num">Vendor share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.vendors.map((v) => (
                      <tr key={v.id}>
                        <td className="small">
                          <Link href={`/admin/vendors/${v.id}`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                            {v.name}
                          </Link>
                        </td>
                        <td className="num">{v.orders}</td>
                        <td className="num">{formatMoney(v.revenueMinor)}</td>
                        <td className="num">{formatMoney(v.commissionMinor)}</td>
                        <td className="num">{formatMoney(v.vendorEarnMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid-2 mb-2">
            <section className="panel card-pad">
              <div className="panel-head">
                <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Refunds</h2>
                <Link href="/admin/refunds" className="btn btn-outline btn-xs">Open refunds</Link>
              </div>
              {data.refunds.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No refunds recorded in this period.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th className="num">Count</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.refunds.map((r) => (
                      <tr key={r.status}>
                        <td className="small">{r.status.replace(/_/g, " ")}</td>
                        <td className="num">{r.count}</td>
                        <td className="num">{formatMoney(r.amountMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel card-pad">
              <div className="panel-head">
                <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Vendor settlements</h2>
                <Link href="/admin/settlements" className="btn btn-outline btn-xs">Open settlements</Link>
              </div>
              {data.settlements.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No settlements created in this period.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th className="num">Count</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.settlements.map((r) => (
                      <tr key={r.status}>
                        <td className="small">{SETTLEMENT_LABEL[r.status] || r.status.replace(/_/g, " ")}</td>
                        <td className="num">{r.count}</td>
                        <td className="num">{formatMoney(r.amountMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="muted tiny" style={{ marginBottom: 0 }}>
                Payout statuses are recorded here; actual bank transfers must be made and referenced by an administrator.
              </p>
            </section>
          </div>

          <div className="grid-2">
            <section className="panel card-pad">
              <div className="panel-head">
                <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Deliveries</h2>
                <Link href="/admin/riders" className="btn btn-outline btn-xs">Open delivery board</Link>
              </div>
              {data.deliveries.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No deliveries booked in this period.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Type</th>
                      <th className="num">Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.deliveries.map((d) => (
                      <tr key={`${d.status}:${d.deliveryType}`}>
                        <td className="small">{DELIVERY_LABEL[d.status] || d.status}</td>
                        <td className="small">{d.deliveryType === "pickup" ? "Pickup" : "Delivery"}</td>
                        <td className="num">{d.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel card-pad">
              <div className="panel-head">
                <div>
                  <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Stock watch</h2>
                  <span className="muted tiny">{data.inventory.published} published · {data.inventory.drafts} drafts · {data.inventory.archived} archived · {data.inventory.pendingApproval} awaiting approval</span>
                </div>
              </div>
              <div className="flex gap-2 wrap mb-2">
                <span className="badge badge-danger">{data.inventory.outOfStock} out of stock</span>
                <span className="badge badge-warn">{data.inventory.lowStock} low stock</span>
              </div>
              {data.inventory.lowStockItems.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No published products are at or below their low-stock threshold.</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">In stock</th>
                      <th className="num">Threshold</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inventory.lowStockItems.map((p) => (
                      <tr key={p.id}>
                        <td className="small">
                          <Link href={`/admin/products/${p.id}`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                            {p.name}
                          </Link>
                        </td>
                        <td className="num">{p.stockQuantity}</td>
                        <td className="num">{p.lowStockThreshold}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <p className="muted tiny" style={{ marginTop: 18 }}>
            Statuses such as {PAYMENT_STATUS_LABEL.paid || "paid"} reflect the live database. Revenue figures are gross amounts paid in the selected period, before refunds unless labelled net.
          </p>
        </>
      ) : null}
    </>
  );
}
