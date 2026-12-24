"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, FULFILMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Detail = {
  order: any;
  allocations: any[];
  webhooks: any[];
};

type Rider = { id: string; name: string; status: string; vehicle?: string; zone?: string };

const DELIVERY_NEXT: Record<string, string[]> = {
  unassigned: ["cancelled"],
  assigned: ["picked_up", "failed", "cancelled"],
  picked_up: ["in_transit", "delivered", "failed"],
  in_transit: ["delivered", "failed"],
  delivered: [],
  failed: [],
  cancelled: [],
};

const DELIVERY_LABEL: Record<string, string> = {
  unassigned: "Unassigned",
  assigned: "Rider assigned",
  picked_up: "Picked up",
  in_transit: "In transit",
  delivered: "Delivered",
  failed: "Failed",
  cancelled: "Cancelled",
};

const NEXT: Record<string, string[]> = {
  paid: ["processing", "shipped", "delivered", "completed"],
  processing: ["shipped", "delivered", "completed"],
  shipped: ["delivered", "completed"],
  delivered: ["completed"],
  completed: [],
  pending_payment: ["cancelled"],
  payment_failed: ["cancelled"],
  cancelled: [],
  refunded: [],
  partially_refunded: [],
};

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const toast = useToast();
  const [data, setData] = useState<Detail | null>(null);
  const [role, setRole] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const canManage = role === "super_admin" || role === "admin";

  const [nextStatus, setNextStatus] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [refundRestock, setRefundRestock] = useState(true);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [assignRider, setAssignRider] = useState("");
  const [deliveryBusy, setDeliveryBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api<Detail>(`/api/admin/orders/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this order.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setRole(r.admin?.role || ""))
      .catch(() => undefined);
    api<{ riders: Rider[] }>("/api/admin/riders")
      .then((r) => setRiders((r.riders || []).filter((x) => x.status === "active")))
      .catch(() => undefined);
  }, [load]);

  async function deliveryAction(body: Record<string, unknown>, key: string) {
    setDeliveryBusy(key);
    try {
      const res = await api<{ message?: string }>("/api/admin/deliveries", { method: "POST", json: body });
      toast(res.message || "Delivery updated.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the delivery.", "error");
    } finally {
      setDeliveryBusy(null);
    }
  }

  const order = data?.order;
  const refundable = useMemo(() => {
    if (!order) return 0;
    const pending = (order.refunds || [])
      .filter((r: any) => r.status === "pending" || r.status === "processing" || r.status === "manual_required")
      .reduce((s: number, r: any) => s + Number(r.amountMinor || 0), 0);
    return Math.max(0, Number(order.amountPaidMinor || 0) - Number(order.amountRefundedMinor || 0) - pending);
  }, [order]);

  async function changeStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!nextStatus) return;
    if (nextStatus === "cancelled" && !window.confirm("Cancel this order? Reserved stock will be released.")) return;
    setBusy("status");
    try {
      const res = await api<Detail & { message: string }>(`/api/admin/orders/${id}`, { method: "PATCH", json: { action: "status", status: nextStatus, note: statusNote || undefined } });
      setData({ order: res.order, allocations: res.allocations, webhooks: res.webhooks });
      toast(res.message || "Order updated.", "success");
      setNextStatus("");
      setStatusNote("");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the order status.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function submitRefund(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) return toast("Enter a refund amount greater than zero.", "info");
    if (Math.round(amt * 100) > refundable) return toast(`The most you can refund right now is ${formatMoney(refundable)}.`, "info");
    if (refundReason.trim().length < 3) return toast("Add a short reason for the refund (it is recorded in the audit trail).", "info");
    if (!window.confirm(`Refund ${formatMoney(Math.round(amt * 100))} for order ${order.orderNumber}?`)) return;
    setBusy("refund");
    try {
      const res = await api<Detail & { message: string }>(`/api/admin/orders/${id}`, {
        method: "PATCH",
        json: { action: "refund", amount: amt, reason: refundReason.trim(), restock: refundRestock },
      });
      setData({ order: res.order, allocations: res.allocations, webhooks: res.webhooks });
      toast(res.message || "Refund recorded.", "success");
      setRefundAmount("");
      setRefundReason("");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not create the refund.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function reconcile(refundId: string) {
    setBusy(`reconcile-${refundId}`);
    try {
      const res = await api<Detail & { message: string }>(`/api/admin/orders/${id}`, { method: "PATCH", json: { action: "reconcile_refund", refundId } });
      setData({ order: res.order, allocations: res.allocations, webhooks: res.webhooks });
      toast(res.message || "Refund reconciled.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not reconcile this refund.", "error");
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading order…</div>;
  if (error || !order) {
    return (
      <div className="error-block">
        {error || "Order not found."}{" "}
        <Link href="/admin/orders" className="btn-link">
          Back to orders
        </Link>
      </div>
    );
  }

  const addr = order.deliveryAddress || {};
  const nextOptions = NEXT[order.status] || [];
  const payments = order.payments || [];
  const refunds = order.refunds || [];
  const fulfilments = order.fulfilments || [];
  const history = order.history || [];

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Order detail</span>
          <h1 className="order-code">{order.orderNumber}</h1>
          <div className="flex gap-2 wrap items-center" style={{ marginTop: 4 }}>
            <span className={`badge badge-${badgeTone(order.status)}`}>{ORDER_STATUS_LABEL[order.status as keyof typeof ORDER_STATUS_LABEL] || order.status}</span>
            <span className={`badge badge-${badgeTone(order.paymentStatus)}`}>{PAYMENT_STATUS_LABEL[order.paymentStatus as keyof typeof PAYMENT_STATUS_LABEL] || order.paymentStatus}</span>
            <span className="muted tiny">Placed {formatDateTime(order.placedAt)} · {order.fulfilmentType}</span>
          </div>
        </div>
        <div className="flex gap-2 wrap">
          <button type="button" className="btn btn-outline btn-sm" onClick={load}>
            Refresh
          </button>
          <Link href="/admin/orders" className="btn btn-outline btn-sm">
            ← All orders
          </Link>
        </div>
      </div>

      {order.paymentStatus === "unpaid" && order.status === "pending_payment" && order.paymentExpiresAt ? (
        <div className="notice warn mb-2 small">
          Awaiting payment. The reserved stock is held until <strong>{formatDateTime(order.paymentExpiresAt)}</strong>; after that the order is automatically expired and stock released.
        </div>
      ) : null}

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Items
              </h2>
              <span className="muted tiny">{order.items.length} line{order.items.length === 1 ? "" : "s"}</span>
            </div>
            {order.items.map((it: any) => (
              <div key={it.id} className="flex gap-2 items-center" style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={it.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 54, height: 54, borderRadius: 10, objectFit: "cover", flex: "0 0 54px" }} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong className="small">{it.productName}</strong>
                  <span className="muted tiny" style={{ display: "block" }}>
                    {it.variantLabel ? `${it.variantLabel} · ` : ""}Qty {it.quantity} × {formatMoney(it.unitPriceMinor)} · Sold by{" "}
                    {it.vendorId ? (
                      <Link href={`/admin/vendors/${it.vendorId}`} style={{ textDecoration: "underline" }}>
                        {it.vendorName}
                      </Link>
                    ) : (
                      "ORVA"
                    )}
                  </span>
                  <span className="muted tiny" style={{ display: "block" }}>
                    Commission {it.commissionRate}% = {formatMoney(it.commissionMinor)} · Vendor {formatMoney(it.vendorEarnMinor)} · ORVA {formatMoney(it.orvaEarnMinor)}
                  </span>
                </div>
                <span className="small nowrap">{formatMoney(it.lineTotalMinor)}</span>
              </div>
            ))}
            <div className="mt-2">
              <div className="summary-row">
                <span>Subtotal</span>
                <span>{formatMoney(order.subtotalMinor)}</span>
              </div>
              {order.discountMinor > 0 ? (
                <div className="summary-row">
                  <span>Discount</span>
                  <span>−{formatMoney(order.discountMinor)}</span>
                </div>
              ) : null}
              <div className="summary-row">
                <span>Delivery</span>
                <span>{order.deliveryFeeMinor > 0 ? formatMoney(order.deliveryFeeMinor) : "Free"}</span>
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
              <div className="summary-row total">
                <span>Net collected</span>
                <span>{formatMoney(order.amountPaidMinor - order.amountRefundedMinor)}</span>
              </div>
            </div>
          </section>

          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Fulfilment
            </h2>
            {fulfilments.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No vendor fulfilments (all items are shipped by ORVA, or the order has not been paid yet).</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Seller</th>
                      <th>Items</th>
                      <th>Status</th>
                      <th>Courier / tracking</th>
                      <th className="num">Vendor share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fulfilments.map((f: any) => (
                      <tr key={f.id}>
                        <td>
                          {f.vendorId ? (
                            <Link href={`/admin/vendors/${f.vendorId}`} style={{ textDecoration: "underline" }}>
                              {f.vendorName}
                            </Link>
                          ) : (
                            "ORVA"
                          )}
                        </td>
                        <td>{formatMoney(f.itemsSubtotalMinor || 0)}</td>
                        <td>
                          <span className={`badge badge-${badgeTone(f.status)}`}>{FULFILMENT_STATUS_LABEL[f.status as keyof typeof FULFILMENT_STATUS_LABEL] || f.status}</span>
                        </td>
                        <td className="small">
                          {f.courier || "—"}
                          {f.trackingNumber ? <span className="muted tiny" style={{ display: "block" }}>{f.trackingNumber}</span> : null}
                        </td>
                        <td className="num">{formatMoney(f.vendorEarnMinor || 0)}</td>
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
                <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                  Rider delivery
                </h2>
                <span className="muted tiny">Logistics record, rider assignment and live delivery milestones.</span>
              </div>
              <div className="flex gap-2 items-center wrap">
                {order.delivery ? (
                  <span className={`badge badge-${badgeTone(order.delivery.status)}`}>{DELIVERY_LABEL[order.delivery.status] || order.delivery.status}</span>
                ) : null}
                <Link href="/admin/riders" className="btn-link small">
                  Delivery board
                </Link>
              </div>
            </div>

            {!order.delivery ? (
              <>
                <p className="muted small">
                  {!order.paidAt
                    ? "A delivery record can be booked once this order is paid."
                    : ["cancelled", "refunded"].includes(order.status)
                      ? "This order is cancelled or refunded, so no delivery can be booked."
                      : "No delivery record exists yet for this paid order."}
                </p>
                {order.paidAt && !["cancelled", "refunded"].includes(order.status) && ["super_admin", "admin", "support"].includes(role) ? (
                  <button type="button" className="btn btn-sm" disabled={deliveryBusy === "create"} onClick={() => deliveryAction({ action: "create", orderId: order.id }, "create")}>
                    {deliveryBusy === "create" ? "Booking…" : "Book delivery"}
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <p className="small" style={{ marginTop: 0 }}>
                  <strong>{order.delivery.deliveryType === "pickup" ? "Pickup" : "Door delivery"}</strong>
                  {order.delivery.riderName ? ` · Rider: ${order.delivery.riderName}${order.delivery.riderVehicle ? ` (${order.delivery.riderVehicle})` : ""}` : " · No rider assigned yet"}
                  <span className="muted tiny" style={{ display: "block" }}>
                    Booked {formatDateTime(order.delivery.createdAt)}
                    {order.delivery.assignedAt ? ` · assigned ${formatDateTime(order.delivery.assignedAt)}` : ""}
                    {order.delivery.pickedUpAt ? ` · picked up ${formatDateTime(order.delivery.pickedUpAt)}` : ""}
                    {order.delivery.deliveredAt ? ` · delivered ${formatDateTime(order.delivery.deliveredAt)}` : ""}
                  </span>
                </p>
                {order.delivery.failedAt || order.delivery.failureReason ? (
                  <div className="notice danger small mb-2">
                    {order.delivery.failureReason || "Delivery attempt failed."}
                    {order.delivery.failedAt ? ` (${formatDateTime(order.delivery.failedAt)})` : ""}
                  </div>
                ) : null}

                {canManage && !["delivered", "failed", "cancelled"].includes(order.delivery.status) ? (
                  <div className="panel card-pad mb-2" style={{ boxShadow: "none", background: "var(--cream)" }}>
                    {["unassigned", "assigned"].includes(order.delivery.status) ? (
                      <div className="flex gap-2 wrap items-end mb-2">
                        <div className="field" style={{ flex: "1 1 240px", marginBottom: 0 }}>
                          <label className="label" htmlFor="ad-rider">
                            {order.delivery.riderId ? "Reassign rider" : "Assign rider"}
                          </label>
                          <select id="ad-rider" className="select" value={assignRider} onChange={(e) => setAssignRider(e.target.value)}>
                            <option value="">Choose an active rider…</option>
                            {riders.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}{r.vehicle ? ` · ${r.vehicle}` : ""}{r.id === order.delivery.riderId ? " (current)" : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!assignRider || deliveryBusy === "assign"}
                          onClick={() => {
                            deliveryAction({ action: "assign", orderId: order.id, riderId: assignRider }, "assign");
                            setAssignRider("");
                          }}
                        >
                          {deliveryBusy === "assign" ? "Assigning…" : order.delivery.riderId ? "Reassign rider" : "Assign rider"}
                        </button>
                        {order.delivery.riderId && order.delivery.status === "assigned" ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={deliveryBusy === "unassign"}
                            onClick={() => {
                              if (window.confirm("Unassign the current rider from this delivery?")) deliveryAction({ action: "assign", orderId: order.id, riderId: null }, "unassign");
                            }}
                          >
                            Unassign
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {order.delivery.status === "unassigned" ? (
                      <p className="muted tiny" style={{ margin: "0 0 8px" }}>Assign an active rider above, or cancel the delivery. Riders can mark pickup once assigned.</p>
                    ) : null}

                    <div className="flex gap-2 wrap">
                      {(DELIVERY_NEXT[order.delivery.status] || []).map((next) => (
                        <button
                          key={next}
                          type="button"
                          className={`btn btn-sm ${next === "cancelled" || next === "failed" ? "btn-outline" : ""}`}
                          disabled={deliveryBusy === `status:${next}` || (["picked_up", "in_transit", "delivered"].includes(next) && !order.delivery.riderId)}
                          onClick={() => {
                            if (next === "failed") {
                              const reason = window.prompt("Why did the delivery fail?");
                              if (!reason) return;
                              deliveryAction({ action: "status", deliveryId: order.delivery.id, status: next, reason }, `status:${next}`);
                            } else {
                              if (next === "cancelled" && !window.confirm("Cancel this delivery? The order itself is not cancelled.")) return;
                              deliveryAction({ action: "status", deliveryId: order.delivery.id, status: next }, `status:${next}`);
                            }
                          }}
                        >
                          {deliveryBusy === `status:${next}` ? "Saving…" : next === "picked_up" ? "Mark picked up" : next === "in_transit" ? "Mark in transit" : next === "delivered" ? "Mark delivered" : next === "failed" ? "Mark failed" : "Cancel delivery"}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {order.delivery.events?.length > 0 ? (
                  <div className="order-timeline">
                    {order.delivery.events.map((e: any) => (
                      <div key={e.id} className="timeline-item">
                        <span className="timeline-dot" />
                        <div>
                          <strong>{DELIVERY_LABEL[e.status] || (e.status === "created" ? "Delivery record created" : String(e.status).replace(/_/g, " "))}</strong>
                          <span className="muted tiny" style={{ display: "block" }}>
                            {formatDateTime(e.createdAt)} · {e.actorType}
                          </span>
                          {e.note ? <p className="small" style={{ margin: "3px 0 0" }}>{e.note}</p> : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </section>

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Payments &amp; split allocations
              </h2>
              <Link href="/admin/payments" className="btn-link small">
                Payment ledger
              </Link>
            </div>
            {payments.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No payment has been started for this order.</p>
            ) : (
              payments.map((p: any) => (
                <div key={p.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="flex between items-center wrap gap-2">
                    <div>
                      <strong className="small" style={{ wordBreak: "break-all" }}>{p.reference}</strong>
                      <span className="muted tiny" style={{ display: "block" }}>
                        {p.provider} · {p.mode} · {p.channel || "—"} · created {formatDateTime(p.createdAt)}
                        {p.paidAt ? ` · paid ${formatDateTime(p.paidAt)}` : ""}
                      </span>
                    </div>
                    <div className="flex gap-2 items-center">
                      <span className={`badge badge-${p.status === "success" ? "success" : p.status === "failed" ? "danger" : "warn"}`}>{p.status}</span>
                      <strong className="small">{formatMoney(p.amountMinor)}</strong>
                    </div>
                  </div>
                  <p className="small" style={{ margin: "6px 0 0" }}>
                    Split:{" "}
                    {p.mode === "mock" || p.provider === "seed" || p.provider === "mock" ? (
                      <span className="badge badge-muted">simulated / not applied in mock mode</span>
                    ) : p.splitApplied ? (
                      <span className="badge badge-success">applied via Paystack ({p.splitType || "dynamic"})</span>
                    ) : (
                      <span className="badge badge-warn">not applied{p.failureReason ? ` — ${p.failureReason}` : ""}</span>
                    )}
                    {p.gatewayResponse ? <span className="muted tiny"> · gateway: {p.gatewayResponse}</span> : null}
                  </p>
                  {p.failureReason && p.mode !== "mock" ? <p className="tiny" style={{ color: "var(--danger)", margin: "4px 0 0" }}>{p.failureReason}</p> : null}
                </div>
              ))
            )}

            {data!.allocations.length > 0 ? (
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Allocation</th>
                      <th>Subaccount</th>
                      <th>Status</th>
                      <th className="num">Vendor share</th>
                      <th className="num">Commission</th>
                      <th className="num">ORVA earn</th>
                      <th className="num">Reversed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data!.allocations.map((a: any) => (
                      <tr key={a.id}>
                        <td>{a.vendorName}</td>
                        <td className="tiny" style={{ wordBreak: "break-all" }}>
                          {a.subaccountCode || "—"}
                          {a.isMock ? <span className="badge badge-muted" style={{ marginLeft: 6 }}>mock</span> : null}
                        </td>
                        <td>
                          <span className={`badge badge-${a.status === "settled" || a.status === "paid" ? "success" : a.status === "reversed" ? "muted" : "warn"}`}>{a.status}</span>
                        </td>
                        <td className="num">{formatMoney(a.amountMinor)}</td>
                        <td className="num">{formatMoney(a.commissionMinor)}</td>
                        <td className="num">{formatMoney(a.orvaEarnMinor)}</td>
                        <td className="num">{a.reversedMinor ? `−${formatMoney(a.reversedMinor)}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <p className="muted tiny" style={{ margin: "10px 0 0" }}>
              Split allocations record what each seller is owed or was routed via Paystack. In mock mode (no Paystack keys) allocations are simulated and never represent real money movement.
            </p>
          </section>

          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Refunds
            </h2>
            {refunds.length === 0 ? (
              <p className="muted small">No refunds have been issued for this order.</p>
            ) : (
              <div className="table-wrap" style={{ marginBottom: 14 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Created</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th className="num">Amount</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {refunds.map((r: any) => (
                      <tr key={r.id}>
                        <td className="small">
                          {formatDateTime(r.createdAt)}
                          {r.processedAt ? <span className="muted tiny" style={{ display: "block" }}>Processed {formatDateTime(r.processedAt)}</span> : null}
                        </td>
                        <td className="small">
                          {r.reason}
                          {r.paystackRefundId ? <span className="muted tiny" style={{ display: "block" }}>Paystack refund: {r.paystackRefundId}</span> : null}
                          {r.error ? <span className="tiny" style={{ color: "var(--danger)", display: "block" }}>{r.error}</span> : null}
                        </td>
                        <td>
                          <span className={`badge badge-${r.status === "processed" ? "success" : r.status === "failed" ? "danger" : r.status === "pending" || r.status === "processing" ? "warn" : "muted"}`}>{String(r.status).replace("_", " ")}</span>
                        </td>
                        <td className="num">{formatMoney(r.amountMinor)}</td>
                        <td className="right">
                          {r.status === "pending" || r.status === "processing" || r.status === "manual_required" ? (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => reconcile(r.id)} disabled={busy === `reconcile-${r.id}`}>
                              {busy === `reconcile-${r.id}` ? "Checking…" : "Reconcile"}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {canManage && refundable > 0 ? (
              <form onSubmit={submitRefund} className="panel card-pad" style={{ boxShadow: "none", background: "var(--cream)", marginBottom: 0 }}>
                <strong className="small" style={{ display: "block", marginBottom: 8 }}>
                  Issue a refund
                </strong>
                <div className="form-row">
                  <div className="field">
                    <label className="label" htmlFor="ref-amt">
                      Amount (GH₵) — up to {formatMoney(refundable)}
                    </label>
                    <input id="ref-amt" className="input" inputMode="decimal" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder={(refundable / 100).toFixed(2)} required />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="ref-reason">
                      Reason *
                    </label>
                    <input id="ref-reason" className="input" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} maxLength={300} placeholder="e.g. Item arrived damaged — customer sent photos" required />
                  </div>
                </div>
                <label className="check mb-2">
                  <input type="checkbox" checked={refundRestock} onChange={(e) => setRefundRestock(e.target.checked)} />
                  <span>Return these items to stock (only tick if the goods are physically back and resellable)</span>
                </label>
                <p className="muted tiny" style={{ marginTop: 0 }}>
                  Refunds are sent to Paystack when live keys are configured; otherwise (mock mode) they are recorded locally. Partial and full refunds reverse vendor allocations proportionally.
                </p>
                <button type="submit" className="btn btn-sm" disabled={busy === "refund"}>
                  {busy === "refund" ? "Processing refund…" : "Record refund"}
                </button>
              </form>
            ) : !canManage ? null : order.amountPaidMinor > 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                Nothing further can be refunded on this order{order.amountRefundedMinor > 0 ? ` (${formatMoney(order.amountRefundedMinor)} already refunded)` : ""}.
              </p>
            ) : (
              <p className="muted small" style={{ marginBottom: 0 }}>Only paid orders can be refunded.</p>
            )}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Customer
            </h2>
            <p className="small" style={{ margin: "0 0 8px" }}>
              <strong>{order.customer?.name || addr.fullName || "Customer"}</strong>
              {order.customer?.id ? (
                <>
                  <br />
                  <Link href={`/admin/customers/${order.customer.id}`} style={{ textDecoration: "underline" }}>
                    Open customer record
                  </Link>
                </>
              ) : null}
              <br />
              {order.email}
              <br />
              {order.phone || "No phone"}
            </p>
            <h3 className="serif" style={{ fontSize: "1.2rem", fontWeight: 500, margin: "14px 0 6px" }}>
              {order.fulfilmentType === "pickup" ? "Pickup" : "Delivery address"}
            </h3>
            <p className="small" style={{ lineHeight: 1.7, margin: 0 }}>
              {addr.fullName || addr.full_name ? (
                <>
                  {addr.fullName || addr.full_name}
                  <br />
                </>
              ) : null}
              {addr.line1 || "—"}
              {addr.line2 ? (
                <>
                  <br />
                  {addr.line2}
                </>
              ) : null}
              <br />
              {[addr.city, addr.region].filter(Boolean).join(", ")}
              {addr.postalCode || addr.postal_code ? ` ${addr.postalCode || addr.postal_code}` : ""}
              <br />
              {addr.country || "Ghana"}
            </p>
            {order.customerNote ? (
              <p className="notice small mt-2" style={{ marginBottom: 0 }}>
                <strong>Customer note:</strong> {order.customerNote}
              </p>
            ) : null}
          </section>

          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Update status
            </h2>
            {!canManage ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                Your role ({role || "support"}) has read-only access to order status and refunds.
              </p>
            ) : nextOptions.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                {order.status === "partially_refunded" || order.status === "refunded" ? "This order has refunds recorded and is closed for status changes." : `No further status changes are available from “${ORDER_STATUS_LABEL[order.status as keyof typeof ORDER_STATUS_LABEL] || order.status}”.`}
              </p>
            ) : (
              <form onSubmit={changeStatus}>
                <div className="field">
                  <label className="label" htmlFor="ao-status">
                    New status
                  </label>
                  <select id="ao-status" className="select" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} required>
                    <option value="">Choose…</option>
                    {nextOptions.map((s) => (
                      <option key={s} value={s}>
                        {ORDER_STATUS_LABEL[s as keyof typeof ORDER_STATUS_LABEL] || s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="ao-note">
                    Note (optional, shown in history)
                  </label>
                  <input id="ao-note" className="input" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} maxLength={300} placeholder="e.g. Dispatched with EMS" />
                </div>
                <button type="submit" className="btn btn-sm btn-block" disabled={!nextStatus || busy === "status"}>
                  {busy === "status" ? "Updating…" : "Update order status"}
                </button>
              </form>
            )}
          </section>

          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              History
            </h2>
            <div className="order-timeline">
              {history.map((h: any, i: number) => (
                <div key={i} className={`timeline-item ${i === 0 ? "latest" : ""}`}>
                  <span className="timeline-dot" />
                  <div>
                    <strong>{String(h.status || h.note || "Update").replace(/_/g, " ")}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>
                      {formatDateTime(h.createdAt || h.at)} · {h.actorType || h.actor_type || "system"}
                    </span>
                    {h.note && h.status ? <p className="small" style={{ margin: "3px 0 0" }}>{h.note}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {data!.webhooks.length > 0 ? (
            <section className="card summary-card">
              <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                Webhook events
              </h2>
              {data!.webhooks.map((w: any) => (
                <div key={w.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="flex between items-center gap-2">
                    <span className="small">{w.eventType || w.event_type}</span>
                    <span className={`badge badge-${w.status === "processed" ? "success" : w.status === "failed" ? "danger" : "warn"}`}>{w.status}</span>
                  </div>
                  <span className="muted tiny">{formatDateTime(w.createdAt || w.created_at)}</span>
                  {w.error ? <span className="tiny" style={{ display: "block", color: "var(--danger)" }}>{w.error}</span> : null}
                </div>
              ))}
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
