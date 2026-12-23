"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, FULFILMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";

type O = {
  fulfilmentId: string;
  fulfilmentStatus: string;
  itemsSubtotalMinor: number;
  vendorEarnMinor: number;
  commissionMinor: number;
  courier: string | null;
  trackingNumber: string | null;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  placedAt: string;
  paidAt: string | null;
  customerName: string;
  fulfilmentType: string;
  itemsSummary: string;
};

export default function VendorOrdersPage() {
  const [orders, setOrders] = useState<O[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (status) sp.set("status", status);
      if (search) sp.set("q", search);
      const res = await api<{ orders: O[] }>(`/api/vendor/orders${sp.toString() ? `?${sp}` : ""}`);
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your orders.");
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Fulfilment</span>
          <h1 className="serif">Orders.</h1>
          <p className="muted small">Paid orders containing your products. Update each order as you prepare, dispatch and deliver it.</p>
        </div>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Filter by fulfilment status">
          {[["", "All"], ["pending", "To prepare"], ["processing", "Processing"], ["shipped", "Shipped"], ["delivered", "Delivered"]].map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={status === k} className={`chip ${status === k ? "active" : ""}`} onClick={() => setStatus(k)}>
              {l}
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
          <input className="input" placeholder="Order number or customer…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>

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
          <h3>No orders here yet</h3>
          <p>When a shopper pays for one of your products, the order appears here with everything you need to fulfil it.</p>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Your items</th>
                <th>Fulfilment</th>
                <th className="num">Your share</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.fulfilmentId}>
                  <td>
                    <strong>{o.orderNumber}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>Paid {o.paidAt ? formatDate(o.paidAt) : formatDate(o.placedAt)}</span>
                    <span className="muted tiny" style={{ display: "block", textTransform: "capitalize" }}>{o.fulfilmentType}</span>
                  </td>
                  <td>{o.customerName}</td>
                  <td style={{ maxWidth: 280 }}>
                    <span className="small">{o.itemsSummary}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${badgeTone(o.fulfilmentStatus)}`}>{FULFILMENT_STATUS_LABEL[o.fulfilmentStatus as keyof typeof FULFILMENT_STATUS_LABEL] || o.fulfilmentStatus}</span>
                    {o.courier ? <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>{o.courier}{o.trackingNumber ? ` · ${o.trackingNumber}` : ""}</span> : null}
                  </td>
                  <td className="num">
                    <strong>{formatMoney(o.vendorEarnMinor)}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>of {formatMoney(o.itemsSubtotalMinor)}</span>
                  </td>
                  <td className="right">
                    <Link href={`/vendor/dashboard/orders/${o.orderId}`} className="btn btn-outline btn-sm">
                      {o.fulfilmentStatus === "pending" ? "Prepare order" : "Open"}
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
