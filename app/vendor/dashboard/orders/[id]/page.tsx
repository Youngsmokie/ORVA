"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, FULFILMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Order = any;

export default function VendorOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ order: Order }>(`/api/vendor/orders/${id}`);
      setOrder(res.order);
      const f = res.order.fulfilments?.[0];
      setCourier(f?.courier || "");
      setTracking(f?.trackingNumber || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this order.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function update(status: string) {
    if (status === "shipped" && (!courier.trim() || !tracking.trim())) {
      toast("Add a courier and tracking number before marking as shipped.", "info");
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ order: Order; message: string }>(`/api/vendor/orders/${id}`, {
        method: "PATCH",
        json: { status, courier: courier.trim() || undefined, trackingNumber: tracking.trim() || undefined, note: note.trim() || undefined },
      });
      setOrder(res.order);
      setNote("");
      toast(res.message || "Fulfilment updated.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update fulfilment.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading order…</div>;
  if (error || !order) {
    return (
      <div className="error-block">
        {error || "Order not found."}{" "}
        <Link href="/vendor/dashboard/orders" className="btn-link">
          Back to orders
        </Link>
      </div>
    );
  }

  const f = order.fulfilments?.[0];
  const fs = f?.status || "pending";
  const addr = order.deliveryAddress || {};
  const open = f && order.status !== "cancelled" && order.status !== "refunded" && fs !== "delivered";
  const vendorSubtotal = (order.items as any[]).reduce((s, it) => s + it.lineTotalMinor, 0);
  const vendorEarn = f?.vendorEarnMinor ?? 0;
  const commission = f?.commissionMinor ?? 0;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Order fulfilment</span>
          <h1 className="order-code">Order {order.orderNumber}</h1>
          <p className="muted small">Placed {formatDateTime(order.placedAt)} · Paid {order.paidAt ? formatDateTime(order.paidAt) : "—"}</p>
        </div>
        <Link href="/vendor/dashboard/orders" className="btn btn-outline btn-sm">
          ← All orders
        </Link>
      </div>

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Your items
              </h2>
              <span className={`badge badge-${badgeTone(fs)}`}>{FULFILMENT_STATUS_LABEL[fs as keyof typeof FULFILMENT_STATUS_LABEL] || fs}</span>
            </div>
            {order.items.map((it: any) => (
              <div key={it.id} className="flex gap-2 items-center" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", flex: "0 0 56px" }} />
                <div className="grow">
                  <strong className="small">{it.productName}</strong>
                  <span className="muted tiny" style={{ display: "block" }}>
                    {it.variantLabel ? `${it.variantLabel} · ` : ""}Qty {it.quantity} × {formatMoney(it.unitPriceMinor)}
                  </span>
                </div>
                <span className="small nowrap">{formatMoney(it.lineTotalMinor)}</span>
              </div>
            ))}
            <div className="mt-2">
              <div className="summary-row">
                <span>Items subtotal</span>
                <span>{formatMoney(vendorSubtotal)}</span>
              </div>
              <div className="summary-row">
                <span>ORVA commission</span>
                <span>−{formatMoney(commission)}</span>
              </div>
              <div className="summary-row total">
                <span>Your share</span>
                <span>{formatMoney(vendorEarn)}</span>
              </div>
            </div>
          </section>

          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Update fulfilment
            </h2>
            {!open ? (
              <p className="notice small">
                {fs === "delivered" ? "This order is marked delivered. Nothing further to do — thank you!" : "This order is closed for fulfilment changes."}
              </p>
            ) : (
              <>
                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="vo-courier">
                      Courier / delivery partner
                    </label>
                    <input id="vo-courier" className="input" value={courier} onChange={(e) => setCourier(e.target.value)} maxLength={80} placeholder="e.g. DHL, EMS, own rider" />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="vo-track">
                      Tracking number
                    </label>
                    <input id="vo-track" className="input" value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={120} placeholder="Tracking / waybill number" />
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor="vo-note">
                    Note for the customer (optional)
                  </label>
                  <input id="vo-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Dispatched this morning — expect delivery in 1–2 days." />
                </div>
                <p className="muted small">Courier and tracking are required before marking an order as shipped. The shopper sees these on their order page.</p>
                <div className="flex gap-2 wrap">
                  {fs === "pending" ? (
                    <button type="button" className="btn" onClick={() => update("processing")} disabled={busy}>
                      {busy ? "Updating…" : "Mark as processing"}
                    </button>
                  ) : null}
                  {fs === "pending" || fs === "processing" ? (
                    <button type="button" className={fs === "pending" ? "btn btn-outline" : "btn"} onClick={() => update("shipped")} disabled={busy}>
                      Mark as shipped
                    </button>
                  ) : null}
                  {fs === "processing" || fs === "shipped" ? (
                    <button type="button" className="btn btn-outline" onClick={() => update("delivered")} disabled={busy}>
                      Mark as delivered
                    </button>
                  ) : null}
                </div>
              </>
            )}
            {f?.shippedAt ? <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>Shipped {formatDateTime(f.shippedAt)}</p> : null}
            {f?.deliveredAt ? <p className="muted tiny" style={{ margin: "2px 0 0" }}>Delivered {formatDateTime(f.deliveredAt)}</p> : null}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              {order.fulfilmentType === "pickup" ? "Pickup contact" : "Deliver to"}
            </h2>
            <p className="small" style={{ lineHeight: 1.7, margin: 0 }}>
              <strong>{addr.fullName || addr.full_name || order.customer?.name || "Customer"}</strong>
              <br />
              {order.phone}
              {order.fulfilmentType !== "pickup" ? (
                <>
                  <br />
                  {[addr.line1, addr.line2].filter(Boolean).join(", ") || "—"}
                  <br />
                  {[addr.city, addr.region].filter(Boolean).join(", ")}
                  {addr.postalCode || addr.postal_code ? ` ${addr.postalCode || addr.postal_code}` : ""}
                  <br />
                  {addr.country || "Ghana"}
                </>
              ) : null}
            </p>
            {order.customerNote ? (
              <p className="notice small mt-2">
                <strong>Customer note:</strong> {order.customerNote}
              </p>
            ) : null}
            <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
              Only share customer details as needed to deliver this order.
            </p>
          </section>
          <section className="card summary-card">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Order status
            </h2>
            <p className="small" style={{ marginTop: 0 }}>
              Overall order: <span className={`badge badge-${badgeTone(order.status)}`}>{String(order.status).replace("_", " ")}</span>
              <br />
              Payment: <span className="badge badge-success">{String(order.paymentStatus).replace("_", " ")}</span>
            </p>
            <p className="muted small">If a customer has a question about delivery or returns, ask them to contact ORVA support so we can help and keep a record.</p>
          </section>
        </aside>
      </div>
    </>
  );
}
