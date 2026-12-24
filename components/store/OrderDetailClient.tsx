"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, FULFILMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";
import { Stars } from "@/components/Icons";

type Order = {
  id: string;
  orderNumber: string;
  email: string;
  phone: string;
  status: string;
  paymentStatus: string;
  fulfilmentType: string;
  subtotalMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  taxMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  amountRefundedMinor: number;
  currency: string;
  deliveryAddress: any;
  customerNote: string | null;
  stockState: string;
  paymentExpiresAt: string | null;
  placedAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  items: any[];
  fulfilments: any[];
  history: any[];
  payments: any[];
  refunds: any[];
  delivery?: {
    id: string;
    status: string;
    deliveryType: string;
    recipientName: string;
    recipientPhone: string;
    addressText: string;
    region: string;
    riderName: string;
    riderVehicle: string;
    assignedAt: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    failedAt: string | null;
    failureReason: string;
    createdAt: string;
    events: { id: string; status: string; note: string; actorType: string; createdAt: string }[];
  } | null;
};

const DELIVERY_STATUS_LABEL: Record<string, string> = {
  unassigned: "Unassigned — awaiting rider",
  assigned: "Rider assigned",
  picked_up: "Picked up",
  in_transit: "In transit",
  delivered: "Delivered",
  failed: "Delivery failed",
  cancelled: "Cancelled",
};

export function OrderDetailClient({ initialOrder, signedIn }: { initialOrder: Order; signedIn: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [order, setOrder] = useState(initialOrder);
  const [busy, setBusy] = useState<"retry" | "refresh" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryEmail, setRetryEmail] = useState("");
  const [reviewFor, setReviewFor] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState<Record<string, boolean>>({});
  const needsGuestEmail = !signedIn;
  const awaitingPayment = ["pending_payment", "payment_failed"].includes(order.status);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await api<{ order: Order }>(`/api/orders/${order.id}`);
      setOrder(res.order);
      return res.order;
    } catch {
      return null;
    }
  }, [order.id]);

  useEffect(() => {
    if (!["pending_payment"].includes(order.status)) return;
    pollRef.current = setInterval(async () => {
      const next = await reload();
      if (next && next.status !== "pending_payment") {
        if (pollRef.current) clearInterval(pollRef.current);
        if (next.status === "paid" || next.paymentStatus === "paid") toast("Payment confirmed — thank you!", "success");
      }
    }, 6000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [order.status, reload, toast]);

  async function refresh() {
    setBusy("refresh");
    setError(null);
    try {
      const next = await reload();
      if (next) toast("Order status refreshed.", "success");
    } finally {
      setBusy(null);
    }
  }

  async function retryPayment() {
    setError(null);
    if (needsGuestEmail && !retryEmail.trim()) {
      setError("Please enter the email address used for this order to continue payment.");
      return;
    }
    setBusy("retry");
    try {
      const res = await api<{ payment: { authorizationUrl: string; reference: string; mode: string } | null }>(`/api/orders/${order.id}`, {
        method: "POST",
        json: needsGuestEmail ? { email: retryEmail.trim() } : {},
      });
      if (!res.payment) {
        setError("Payment could not be started. Please try again.");
        return;
      }
      if (res.payment.mode === "mock") {
        router.push(`/checkout/mock?reference=${encodeURIComponent(res.payment.reference)}`);
      } else {
        window.location.href = res.payment.authorizationUrl;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start payment. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function submitReview(e: React.FormEvent, productId: string) {
    e.preventDefault();
    setReviewError(null);
    setReviewBusy(true);
    try {
      await api("/api/account", { method: "PATCH", json: { action: "review", productId, rating, title, body } });
      toast("Thank you — your review is now published.", "success");
      setReviewed((r) => ({ ...r, [productId]: true }));
      setReviewFor(null);
      setTitle("");
      setBody("");
      setRating(5);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Could not publish your review.");
    } finally {
      setReviewBusy(false);
    }
  }

  async function copyOrderNumber() {
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      toast("Order number copied.", "success");
    } catch {
      /* clipboard unavailable */
    }
  }

  const addr = order.deliveryAddress || {};
  const canReview = ["delivered", "completed"].includes(order.status);
  const latestPayment = order.payments[0];
  const canRetry = awaitingPayment || order.status === "payment_failed";

  return (
    <>
      <div className="order-head panel card-pad mb-2">
        <div className="flex between items-start wrap gap-3">
          <div>
            <span className="eyebrow no-line">Order</span>
            <h1 className="order-code" style={{ margin: "4px 0 6px", fontSize: "1.8rem" }}>
              {order.orderNumber}
            </h1>
            <p className="muted small" style={{ margin: 0 }}>
              Placed {formatDateTime(order.placedAt)} · {order.fulfilmentType === "pickup" ? "Pickup" : "Delivery"} · {order.email}
              <button type="button" className="btn-link tiny" style={{ marginLeft: 8 }} onClick={copyOrderNumber}>
                Copy number
              </button>
            </p>
          </div>
          <div className="flex gap-2 wrap">
            <span className={`badge badge-${badgeTone(order.status)}`} style={{ fontSize: "0.78rem", padding: "7px 12px" }}>
              {ORDER_STATUS_LABEL[order.status as keyof typeof ORDER_STATUS_LABEL] || order.status}
            </span>
            <span className={`badge badge-${badgeTone(order.paymentStatus)}`} style={{ fontSize: "0.78rem", padding: "7px 12px" }}>
              Payment: {PAYMENT_STATUS_LABEL[order.paymentStatus as keyof typeof PAYMENT_STATUS_LABEL] || order.paymentStatus}
            </span>
          </div>
        </div>

        {order.status === "pending_payment" ? (
          <div className="notice warn mt-2 small">
            This order is awaiting payment{order.paymentExpiresAt ? ` — please complete payment before ${formatDateTime(order.paymentExpiresAt)}` : ""}. Stock is reserved while payment is pending. Once payment is confirmed you&apos;ll see it reflected here automatically.
          </div>
        ) : null}

        {error ? (
          <div className="notice danger mt-2" role="alert">
            {error}
          </div>
        ) : null}

        {(canRetry || order.status === "pending_payment") && (
          <div className="mt-3 flex items-end gap-2 wrap">
            {needsGuestEmail && canRetry ? (
              <div className="field" style={{ margin: 0, minWidth: 240 }}>
                <label className="label" htmlFor="od-email">
                  Email used for this order
                </label>
                <input id="od-email" className="input" type="email" value={retryEmail} onChange={(e) => setRetryEmail(e.target.value)} placeholder="you@example.com" />
              </div>
            ) : null}
            {canRetry ? (
              <button type="button" className="btn" onClick={retryPayment} disabled={busy !== null}>
                {busy === "retry" ? "Starting payment…" : order.status === "payment_failed" ? "Retry payment" : "Complete payment"}
              </button>
            ) : null}
            <button type="button" className="btn btn-outline" onClick={refresh} disabled={busy !== null}>
              {busy === "refresh" ? "Refreshing…" : "Refresh status"}
            </button>
          </div>
        )}

        {order.paymentStatus === "paid" && order.status === "paid" ? (
          <p className="muted small mt-2" style={{ marginBottom: 0 }}>
            Payment received{order.paidAt ? ` on ${formatDateTime(order.paidAt)}` : ""}. The vendor(s) have been notified and will prepare your order.
          </p>
        ) : null}
      </div>

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, marginTop: 0 }}>
              Items ({order.items.length})
            </h2>
            {order.items.map((it) => (
              <div key={it.id} className="order-item" style={{ padding: "14px 0", borderBottom: "1px solid var(--line)" }}>
                <div className="flex gap-3 items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={it.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 70, height: 70, objectFit: "cover", borderRadius: 10, flex: "0 0 70px" }} />
                  <div className="grow">
                    <span className="eyebrow no-line tiny">{it.vendorName}</span>
                    <div>
                      {it.productSlug ? (
                        <Link href={`/product/${it.productSlug}`} style={{ fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>
                          {it.productName}
                        </Link>
                      ) : (
                        <strong>{it.productName}</strong>
                      )}
                    </div>
                    <span className="muted small">
                      {it.variantLabel ? `${it.variantLabel} · ` : ""}Qty {it.quantity} × {formatMoney(it.unitPriceMinor)}
                    </span>
                  </div>
                  <strong className="nowrap">{formatMoney(it.lineTotalMinor)}</strong>
                </div>
                {canReview && signedIn && it.productId ? (
                  reviewed[it.productId] ? (
                    <p className="notice success tiny mt-2" style={{ marginBottom: 0 }}>
                      Thanks — your review for {it.productName} is published.
                    </p>
                  ) : reviewFor === it.productId ? (
                    <form onSubmit={(e) => submitReview(e, it.productId)} className="panel card-pad mt-2">
                      <strong className="small">Write a review for {it.productName}</strong>
                      {reviewError ? (
                        <div className="notice danger tiny mt-1" role="alert">
                          {reviewError}
                        </div>
                      ) : null}
                      <div className="field mt-2">
                        <span className="label">Your rating</span>
                        <div className="flex gap-1" role="radiogroup" aria-label="Rating">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => setRating(n)} style={{ background: "none", border: 0, cursor: "pointer", padding: 2, color: n <= rating ? "var(--gold)" : "var(--line-2)" }}>
                              <Stars value={1} size={22} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="field">
                        <label className="label" htmlFor={`rv-title-${it.id}`}>
                          Review title
                        </label>
                        <input id={`rv-title-${it.id}`} className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Sums up your experience" />
                      </div>
                      <div className="field">
                        <label className="label" htmlFor={`rv-body-${it.id}`}>
                          Your review
                        </label>
                        <textarea id={`rv-body-${it.id}`} className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} required placeholder="What did you like? How was the quality?" />
                      </div>
                      <div className="flex gap-2 wrap">
                        <button type="submit" className="btn btn-sm" disabled={reviewBusy}>
                          {reviewBusy ? "Publishing…" : "Publish review"}
                        </button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewFor(null)} disabled={reviewBusy}>
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="btn-link small mt-1"
                      onClick={() => {
                        setReviewFor(it.productId);
                        setReviewError(null);
                        setRating(5);
                        setTitle("");
                        setBody("");
                      }}
                    >
                      ★ Write a review
                    </button>
                  )
                ) : null}
              </div>
            ))}
            {canReview && !signedIn ? (
              <p className="muted small mt-2" style={{ marginBottom: 0 }}>
                <Link href="/login?next=/account/orders" style={{ textDecoration: "underline" }}>
                  Sign in
                </Link>{" "}
                to leave a review for the items in this order.
              </p>
            ) : null}
          </section>

          {order.delivery ? (
            <section className="panel card-pad mb-2">
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <h2 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, margin: 0 }}>
                  Rider delivery
                </h2>
                <span className={`badge badge-${badgeTone(order.delivery.status)}`}>{DELIVERY_STATUS_LABEL[order.delivery.status] || order.delivery.status}</span>
              </div>
              <p className="muted small" style={{ margin: "0 0 8px" }}>
                {order.delivery.deliveryType === "pickup" ? "Pickup" : "Door delivery"}
                {order.delivery.riderName ? ` · Rider: ${order.delivery.riderName}${order.delivery.riderVehicle ? ` (${order.delivery.riderVehicle})` : ""}` : " · A rider has not been assigned yet."}
              </p>
              {order.delivery.failureReason ? (
                <div className="notice danger small mb-2" role="status">
                  Delivery issue: {order.delivery.failureReason}
                </div>
              ) : null}
              {order.delivery.events.length > 0 ? (
                <div className="timeline">
                  {order.delivery.events.map((e) => (
                    <div key={e.id} className="timeline-item">
                      <span className="dot" />
                      <div>
                        <strong className="small">{DELIVERY_STATUS_LABEL[e.status] || (e.status === "created" ? "Delivery record created" : e.status.replace(/_/g, " "))}</strong>
                        <span className="muted tiny" style={{ display: "block" }}>
                          {formatDateTime(e.createdAt)}
                        </span>
                        {e.note ? <p className="small" style={{ margin: "3px 0 0" }}>{e.note}</p> : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          {order.fulfilments?.length > 0 ? (
            <section className="panel card-pad mb-2">
              <h2 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, marginTop: 0 }}>
                Fulfilment &amp; tracking
              </h2>
              {order.fulfilments.map((f) => (
                <div key={f.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="flex between items-center wrap gap-2">
                    <strong>{f.vendorName}</strong>
                    <span className={`badge badge-${badgeTone(f.status)}`}>{FULFILMENT_STATUS_LABEL[f.status as keyof typeof FULFILMENT_STATUS_LABEL] || f.status}</span>
                  </div>
                  <p className="muted small" style={{ margin: "4px 0 0" }}>
                    {f.courier ? `Courier: ${f.courier}` : "Courier details will appear when dispatched."}
                    {f.trackingNumber ? ` · Tracking: ${f.trackingNumber}` : ""}
                  </p>
                  {f.shippedAt ? <p className="muted tiny" style={{ margin: "2px 0 0" }}>Shipped {formatDateTime(f.shippedAt)}</p> : null}
                  {f.deliveredAt ? <p className="muted tiny" style={{ margin: "2px 0 0" }}>Delivered {formatDateTime(f.deliveredAt)}</p> : null}
                </div>
              ))}
            </section>
          ) : null}

          <section className="panel card-pad">
            <h2 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, marginTop: 0 }}>
              Order timeline
            </h2>
            <div className="timeline">
              {order.history.map((h) => (
                <div key={h.id} className="timeline-item">
                  <span className="dot" />
                  <div>
                    <strong className="small">{ORDER_STATUS_LABEL[h.status as keyof typeof ORDER_STATUS_LABEL] || h.status}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>
                      {formatDateTime(h.createdAt)} · {h.actorType}
                    </span>
                    {h.note ? <p className="small" style={{ margin: "3px 0 0" }}>{h.note}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, marginTop: 0 }}>
              Payment summary
            </h2>
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{formatMoney(order.subtotalMinor)}</span>
            </div>
            {order.discountMinor > 0 ? (
              <div className="summary-row discount">
                <span>Discount</span>
                <span>−{formatMoney(order.discountMinor)}</span>
              </div>
            ) : null}
            <div className="summary-row">
              <span>Delivery</span>
              <span>{order.deliveryFeeMinor === 0 ? "Free" : formatMoney(order.deliveryFeeMinor)}</span>
            </div>
            {order.taxMinor > 0 ? (
              <div className="summary-row">
                <span>Tax</span>
                <span>{formatMoney(order.taxMinor)}</span>
              </div>
            ) : null}
            <div className="summary-row total">
              <span>Order total</span>
              <span>{formatMoney(order.totalMinor)}</span>
            </div>
            <div className="summary-row">
              <span>Amount paid</span>
              <span>{formatMoney(order.amountPaidMinor)}</span>
            </div>
            {order.amountRefundedMinor > 0 ? (
              <div className="summary-row">
                <span>Refunded</span>
                <span>−{formatMoney(order.amountRefundedMinor)}</span>
              </div>
            ) : null}
            {latestPayment ? (
              <p className="muted tiny mt-2" style={{ marginBottom: 0, wordBreak: "break-all" }}>
                {latestPayment.provider === "seed" ? "Demo order" : `Payment via ${latestPayment.provider}`} · Ref: {latestPayment.reference}
                {latestPayment.gatewayResponse ? ` · ${latestPayment.gatewayResponse}` : ""}
              </p>
            ) : null}
            {order.refunds?.length > 0 ? (
              <div className="mt-2">
                <strong className="small">Refunds</strong>
                {order.refunds.map((r) => (
                  <p key={r.id} className="muted small" style={{ margin: "4px 0 0" }}>
                    {formatMoney(r.amountMinor)} · {r.status} · {r.reason || "Refund"}
                  </p>
                ))}
              </div>
            ) : null}
          </section>

          <section className="card summary-card">
            <h2 className="serif" style={{ fontSize: "1.4rem", fontWeight: 500, marginTop: 0 }}>
              {order.fulfilmentType === "pickup" ? "Pickup contact" : "Delivery address"}
            </h2>
            <p className="small" style={{ margin: 0, lineHeight: 1.7 }}>
              <strong>{addr.fullName || addr.full_name || addr.name || "—"}</strong>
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
              <p className="muted small mt-2" style={{ marginBottom: 0 }}>
                <strong>Note:</strong> {order.customerNote}
              </p>
            ) : null}
            <Link href="/support" className="btn btn-outline btn-sm btn-block mt-3">
              Need help with this order?
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
