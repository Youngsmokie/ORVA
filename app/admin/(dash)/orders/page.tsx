"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";

type Row = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
  fulfilmentType: string;
  placedAt: string;
  paidAt: string | null;
  customerName: string;
  customerEmail: string;
  phone: string;
  isGuest: boolean;
  itemCount: number;
  unitCount: number;
  refundCount: number;
};
type Payload = { orders: Row[]; counts: Record<string, number> };

const TABS: { k: string; label: string; countKey?: string }[] = [
  { k: "", label: "All", countKey: "total" },
  { k: "pending_payment", label: "Awaiting payment", countKey: "pending_payment" },
  { k: "payment_failed", label: "Payment failed", countKey: "payment_failed" },
  { k: "paid", label: "To fulfil", countKey: "to_fulfil" },
  { k: "in_transit", label: "In transit", countKey: "in_transit" },
  { k: "completed", label: "Completed", countKey: "completed" },
  { k: "refunded", label: "Refunded", countKey: "refunded" },
  { k: "cancelled", label: "Cancelled", countKey: "cancelled" },
];

const QUERY_STATUS: Record<string, string> = { in_transit: "shipped", refunded: "refunded", "": "", paid: "paid" };

export default function AdminOrdersPage() {
  const [tab, setTab] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (tab) sp.set("status", QUERY_STATUS[tab] ?? tab);
      if (search) sp.set("q", search);
      setData(await api<Payload>(`/api/admin/orders${sp.toString() ? `?${sp}` : ""}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load orders.");
    } finally {
      setLoading(false);
    }
  }, [tab, search]);

  useEffect(() => {
    load();
  }, [load]);

  const orders = data?.orders || [];
  const c = data?.counts || {};

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Orders</span>
          <h1 className="serif">Orders.</h1>
          <p className="muted small">Every order across ORVA and vendor stores, with payment, fulfilment and refund state.</p>
        </div>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Filter orders by status">
          {TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} className={`chip ${tab === t.k ? "active" : ""}`} onClick={() => setTab(t.k)}>
              {t.label} <span style={{ opacity: 0.6 }}>{c[t.countKey || t.k] ?? 0}</span>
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
          <input className="input" placeholder="Order number, customer, email, phone…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>

      {search ? (
        <p className="muted small" style={{ marginTop: -4 }}>
          Showing results for “{search}”.{" "}
          <button type="button" className="btn-link small" onClick={() => { setQ(""); setSearch(""); }}>
            Clear search
          </button>
        </p>
      ) : null}

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading orders…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="empty-state">
          <h3>No orders found</h3>
          <p>No orders match this view. Try another status tab or clear your search.</p>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Order status</th>
                <th>Payment</th>
                <th className="num">Total</th>
                <th className="num">Paid</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/admin/orders/${o.id}`} style={{ textDecoration: "underline", fontWeight: 600 }}>
                      {o.orderNumber}
                    </Link>
                    <span className="muted tiny" style={{ display: "block" }}>{formatDate(o.placedAt)}</span>
                    <span className="muted tiny" style={{ display: "block", textTransform: "capitalize" }}>{o.fulfilmentType}</span>
                  </td>
                  <td>
                    {o.customerName || "Guest"}
                    {o.isGuest ? <span className="badge badge-muted" style={{ marginLeft: 6 }}>guest</span> : null}
                    <span className="muted tiny" style={{ display: "block" }}>{o.customerEmail}</span>
                  </td>
                  <td className="nowrap">
                    {o.itemCount} item{o.itemCount === 1 ? "" : "s"}
                    <span className="muted tiny" style={{ display: "block" }}>{o.unitCount} unit{o.unitCount === 1 ? "" : "s"}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${badgeTone(o.status)}`}>{ORDER_STATUS_LABEL[o.status as keyof typeof ORDER_STATUS_LABEL] || o.status}</span>
                    {o.refundCount > 0 ? <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>{o.refundCount} refund record{o.refundCount === 1 ? "" : "s"}</span> : null}
                  </td>
                  <td>
                    <span className={`badge badge-${badgeTone(o.paymentStatus)}`}>{PAYMENT_STATUS_LABEL[o.paymentStatus as keyof typeof PAYMENT_STATUS_LABEL] || o.paymentStatus}</span>
                  </td>
                  <td className="num">{formatMoney(o.totalMinor)}</td>
                  <td className="num">
                    {formatMoney(o.amountPaidMinor)}
                    {o.amountRefundedMinor > 0 ? <span className="muted tiny" style={{ display: "block" }}>−{formatMoney(o.amountRefundedMinor)} refunded</span> : null}
                  </td>
                  <td className="right">
                    <Link href={`/admin/orders/${o.id}`} className="btn btn-outline btn-sm">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
