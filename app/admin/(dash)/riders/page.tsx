"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Rider = {
  id: string; name: string; phone: string; email: string; vehicle: string; zone: string; status: string; notes: string;
  lastLoginAt: string | null; createdAt: string; activeDeliveries: number; deliveredCount: number;
};
type Event = { id: string; status: string; note: string; actorType: string; actorName: string; createdAt: string };
type Delivery = {
  id: string; orderId: string; orderNumber: string; orderStatus: string; orderPaymentStatus: string; orderTotalMinor: number;
  fulfilmentType: string; status: string; deliveryType: string; recipientName: string; recipientPhone: string; addressText: string;
  region: string; notes: string; riderId: string | null; riderName: string; riderPhone: string; riderVehicle: string;
  assignedAt: string | null; pickedUpAt: string | null; deliveredAt: string | null; failedAt: string | null; failureReason: string;
  createdAt: string; events: Event[];
};
type ReadyOrder = { id: string; orderNumber: string; status: string; totalMinor: number; fulfilmentType: string; paidAt: string | null; recipientName: string; recipientPhone: string; addressText: string; region: string };
type Payload = { deliveries: Delivery[]; readyOrders: ReadyOrder[]; counts: { unassigned: number; active: number; delivered: number; failed: number; readyToBook: number } };

const STATUS_LABEL: Record<string, string> = {
  unassigned: "Unassigned", assigned: "Rider assigned", picked_up: "Picked up", in_transit: "In transit",
  delivered: "Delivered", failed: "Failed", cancelled: "Cancelled",
};
const NEXT: Record<string, string[]> = {
  assigned: ["picked_up", "failed", "cancelled"],
  picked_up: ["in_transit", "delivered", "failed"],
  in_transit: ["delivered", "failed"],
};

const EMPTY_RIDER = { name: "", phone: "", email: "", vehicle: "", zone: "", password: "", notes: "" };

export default function AdminRidersPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"deliveries" | "riders">("deliveries");
  const [statusFilter, setStatusFilter] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [riderModal, setRiderModal] = useState(false);
  const [riderForm, setRiderForm] = useState({ ...EMPTY_RIDER });
  const [riderSaving, setRiderSaving] = useState(false);
  const [riderError, setRiderError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [d, r, auth] = await Promise.all([
        api<Payload>("/api/admin/deliveries"),
        api<{ riders: Rider[] }>("/api/admin/riders"),
        api<{ admin: { role: string } | null }>("/api/admin/auth"),
      ]);
      setData(d);
      setRiders(r.riders || []);
      setCanManage(Boolean(auth.admin && ["super_admin", "admin"].includes(auth.admin.role)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deliveries and riders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function deliveriesAction(body: Record<string, unknown>, key: string, ok?: string) {
    setBusy(key);
    try {
      const res = await api<{ message?: string }>("/api/admin/deliveries", { method: "POST", json: body });
      toast(res.message || ok || "Updated.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the delivery.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function riderAction(body: Record<string, unknown>, key: string) {
    setBusy(key);
    try {
      const res = await api<{ message?: string }>("/api/admin/riders", { method: "PATCH", json: body });
      toast(res.message || "Rider updated.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the rider.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function createRider(e: React.FormEvent) {
    e.preventDefault();
    setRiderError(null);
    setRiderSaving(true);
    try {
      const res = await api<{ message: string }>("/api/admin/riders", { method: "POST", json: riderForm });
      toast(res.message || "Rider added.", "success");
      setRiderModal(false);
      setRiderForm({ ...EMPTY_RIDER });
      await load();
    } catch (err) {
      setRiderError(err instanceof Error ? err.message : "Could not add the rider.");
    } finally {
      setRiderSaving(false);
    }
  }

  const activeRiders = riders.filter((r) => r.status === "active");
  const deliveries = (data?.deliveries || []).filter((d) => !statusFilter || d.status === statusFilter);
  const c = data?.counts;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Logistics</span>
          <h1 className="serif">Riders &amp; deliveries.</h1>
          <p className="muted small">Book deliveries for paid orders, assign riders, and follow every pickup through to delivery. Riders sign in at <Link href="/rider/login" style={{ textDecoration: "underline" }}>/rider/login</Link>.</p>
        </div>
        <div className="flex gap-2 wrap">
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
          {canManage ? <button type="button" className="btn btn-sm" onClick={() => { setRiderForm({ ...EMPTY_RIDER }); setRiderError(null); setRiderModal(true); }}>+ Add rider</button> : null}
        </div>
      </div>

      {loading && !data ? (
        <div className="loading-block"><span className="spinner" /> Loading logistics…</div>
      ) : error ? (
        <div className="error-block">{error} <button type="button" className="btn-link" onClick={load}>Retry</button></div>
      ) : data ? (
        <>
          <div className="stat-grid cols-5">
            <div className="stat-card"><div className="stat-label">Ready to book</div><strong className="stat-value">{c?.readyToBook ?? 0}</strong><div className="stat-sub">Paid orders without a delivery</div></div>
            <div className="stat-card"><div className="stat-label">Unassigned</div><strong className="stat-value">{c?.unassigned ?? 0}</strong><div className="stat-sub">Booked, no rider yet</div></div>
            <div className="stat-card"><div className="stat-label">Active</div><strong className="stat-value">{c?.active ?? 0}</strong><div className="stat-sub">Assigned, picked up or in transit</div></div>
            <div className="stat-card"><div className="stat-label">Delivered</div><strong className="stat-value">{c?.delivered ?? 0}</strong><div className="stat-sub">Confirmed by rider or admin</div></div>
            <div className="stat-card"><div className="stat-label">Failed</div><strong className="stat-value">{c?.failed ?? 0}</strong><div className="stat-sub">Needs follow-up</div></div>
          </div>

          <div className="chips mb-2" role="tablist" aria-label="Logistics sections">
            <button type="button" role="tab" aria-selected={tab === "deliveries"} className={`chip ${tab === "deliveries" ? "active" : ""}`} onClick={() => setTab("deliveries")}>Deliveries <span style={{ opacity: 0.6 }}>{data.deliveries.length}</span></button>
            <button type="button" role="tab" aria-selected={tab === "riders"} className={`chip ${tab === "riders" ? "active" : ""}`} onClick={() => setTab("riders")}>Riders <span style={{ opacity: 0.6 }}>{riders.length}</span></button>
          </div>

          {tab === "deliveries" ? (
            <>
              {data.readyOrders.length > 0 ? (
                <div className="panel card-pad mb-2">
                  <div className="panel-head">
                    <h2 className="serif" style={{ margin: 0, fontWeight: 500 }}>Ready to book ({data.readyOrders.length})</h2>
                    <span className="muted tiny">Paid orders with no delivery record yet</span>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr><th>Order</th><th>Recipient / address</th><th>Paid</th><th /></tr>
                      </thead>
                      <tbody>
                        {data.readyOrders.map((o) => (
                          <tr key={o.id}>
                            <td className="small"><Link href={`/admin/orders/${o.id}`} style={{ textDecoration: "underline", fontWeight: 600 }}><span className="order-code">{o.orderNumber}</span></Link><span className="muted tiny" style={{ display: "block" }}>{o.fulfilmentType}</span></td>
                            <td className="small">{o.recipientName || "Customer"}{o.recipientPhone ? ` · ${o.recipientPhone}` : ""}<span className="muted tiny" style={{ display: "block" }}>{o.addressText || "Pickup / no address"}</span></td>
                            <td className="small">{formatDateTime(o.paidAt)}</td>
                            <td className="right">
                              {canManage || true ? (
                                <button type="button" className="btn btn-sm" disabled={busy === `create:${o.id}`} onClick={() => deliveriesAction({ action: "create", orderId: o.id }, `create:${o.id}`, "Delivery booked.")}>
                                  {busy === `create:${o.id}` ? "Booking…" : "Book delivery"}
                                </button>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              <div className="chips mb-2" role="tablist" aria-label="Filter deliveries by status">
                {["", "unassigned", "assigned", "picked_up", "in_transit", "delivered", "failed", "cancelled"].map((k) => (
                  <button key={k || "all"} type="button" role="tab" aria-selected={statusFilter === k} className={`chip ${statusFilter === k ? "active" : ""}`} onClick={() => setStatusFilter(k)}>
                    {k ? STATUS_LABEL[k] : "All"} <span style={{ opacity: 0.6 }}>{(data.deliveries || []).filter((d) => !k || d.status === k).length}</span>
                  </button>
                ))}
              </div>

              {deliveries.length === 0 ? (
                <div className="empty-state">
                  <h3>No deliveries in this view</h3>
                  <p>Book a delivery from a paid order above. Deliveries appear here with rider assignment, live status and the full event history.</p>
                </div>
              ) : (
                <div className="table-wrap panel" style={{ padding: 0 }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Order / recipient</th>
                        <th>Status</th>
                        <th>Rider</th>
                        <th>Timeline</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deliveries.map((d) => {
                        const closed = ["delivered", "failed", "cancelled"].includes(d.status);
                        const open = expanded === d.id;
                        return (
                          <tr key={d.id}>
                            <td className="small">
                              <Link href={`/admin/orders/${d.orderId}`} style={{ textDecoration: "underline", fontWeight: 600 }}><span className="order-code">{d.orderNumber}</span></Link>
                              <span className="muted tiny" style={{ display: "block" }}>{d.recipientName || "Customer"}{d.recipientPhone ? ` · ${d.recipientPhone}` : ""}</span>
                              <span className="muted tiny" style={{ display: "block", maxWidth: 300 }}>{d.addressText || "Pickup / no address"}</span>
                              {d.notes ? <span className="muted tiny" style={{ display: "block", whiteSpace: "pre-line" }}>{d.notes}</span> : null}
                            </td>
                            <td>
                              <span className={`badge badge-${badgeTone(d.status)}`}>{STATUS_LABEL[d.status] || d.status}</span>
                              {d.failureReason ? <span className="tiny" style={{ display: "block", color: "var(--danger)", marginTop: 3, maxWidth: 200 }}>{d.failureReason}</span> : null}
                              <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>{d.deliveryType === "pickup" ? "Pickup" : "Delivery"} · booked {formatDateTime(d.createdAt)}</span>
                            </td>
                            <td className="small">
                              {d.riderId ? (
                                <>
                                  <strong>{d.riderName}</strong>
                                  <span className="muted tiny" style={{ display: "block" }}>{d.riderPhone}{d.riderVehicle ? ` · ${d.riderVehicle}` : ""}</span>
                                </>
                              ) : (
                                <span className="muted">Not assigned</span>
                              )}
                              {canManage && d.status !== "cancelled" && !["picked_up", "in_transit", "delivered", "failed"].includes(d.status) ? (
                                <select
                                  className="select select-sm"
                                  style={{ marginTop: 6, maxWidth: 170 }}
                                  value={d.riderId || ""}
                                  disabled={Boolean(busy)}
                                  onChange={(e) => deliveriesAction({ action: "assign", orderId: d.orderId, riderId: e.target.value || null }, `assign:${d.id}`)}
                                  aria-label={`Assign rider to order ${d.orderNumber}`}
                                >
                                  <option value="">{d.riderId ? "Unassign rider" : "Assign rider…"}</option>
                                  {activeRiders.map((r) => (
                                    <option key={r.id} value={r.id}>{r.name} ({r.zone || r.phone})</option>
                                  ))}
                                </select>
                              ) : null}
                            </td>
                            <td className="small">
                              <button type="button" className="btn-link tiny" onClick={() => setExpanded(open ? null : d.id)}>
                                {open ? "Hide" : `${d.events.length} event${d.events.length === 1 ? "" : "s"}`}
                              </button>
                              {open ? (
                                <ul style={{ margin: "6px 0 0", paddingLeft: 16, maxWidth: 280 }}>
                                  {d.events.map((e) => (
                                    <li key={e.id} className="tiny" style={{ marginBottom: 4 }}>
                                      <strong>{STATUS_LABEL[e.status] || e.status}</strong> · {formatDateTime(e.createdAt)}
                                      {e.note ? <span className="muted"> — {e.note}</span> : null}
                                      <span className="muted"> ({e.actorName || e.actorType})</span>
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </td>
                            <td>
                              {canManage ? (
                                <div className="flex gap-1 wrap" style={{ maxWidth: 230 }}>
                                  {(NEXT[d.status] || []).map((next) => (
                                    <button
                                      key={next}
                                      type="button"
                                      className={`btn btn-xs ${next === "failed" ? "btn-danger-soft" : "btn-outline"}`}
                                      disabled={Boolean(busy)}
                                      onClick={() => {
                                        if (next === "failed") {
                                          const reason = window.prompt("Why did the delivery fail?");
                                          if (!reason) return;
                                          deliveriesAction({ action: "status", deliveryId: d.id, status: "failed", reason }, `status:${d.id}`);
                                        } else {
                                          deliveriesAction({ action: "status", deliveryId: d.id, status: next }, `status:${d.id}`);
                                        }
                                      }}
                                    >
                                      {next === "picked_up" ? "Picked up" : next === "in_transit" ? "In transit" : next === "delivered" ? "Delivered" : next === "failed" ? "Failed" : "Cancel"}
                                    </button>
                                  ))}
                                  {!closed && d.status === "unassigned" ? <span className="muted tiny">Assign a rider first</span> : null}
                                </div>
                              ) : (
                                <span className="muted tiny">View only</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              {riders.length === 0 ? (
                <div className="empty-state">
                  <h3>No riders yet</h3>
                  <p>Add your first rider to start assigning deliveries. Riders sign in at /rider/login with the email/phone and password you set.</p>
                  {canManage ? <button type="button" className="btn btn-sm" onClick={() => { setRiderForm({ ...EMPTY_RIDER }); setRiderError(null); setRiderModal(true); }}>+ Add rider</button> : null}
                </div>
              ) : (
                <div className="table-wrap panel" style={{ padding: 0 }}>
                  <table className="table">
                    <thead>
                      <tr><th>Rider</th><th>Contact</th><th>Zone / vehicle</th><th>Status</th><th className="num">Active</th><th className="num">Delivered</th><th>Last sign-in</th><th>Actions</th></tr>
                    </thead>
                    <tbody>
                      {riders.map((r) => (
                        <tr key={r.id}>
                          <td className="small"><strong>{r.name}</strong>{r.notes ? <span className="muted tiny" style={{ display: "block" }}>{r.notes}</span> : null}</td>
                          <td className="small">{r.phone}<span className="muted tiny" style={{ display: "block" }}>{r.email || "No email"}</span></td>
                          <td className="small">{r.zone || "—"}<span className="muted tiny" style={{ display: "block" }}>{r.vehicle || "—"}</span></td>
                          <td><span className={`badge badge-${r.status === "active" ? "success" : "danger"}`}>{r.status === "active" ? "Active" : "Suspended"}</span></td>
                          <td className="num">{r.activeDeliveries}</td>
                          <td className="num">{r.deliveredCount}</td>
                          <td className="small">{r.lastLoginAt ? formatDateTime(r.lastLoginAt) : <span className="muted">Never</span>}</td>
                          <td>
                            {canManage ? (
                              <div className="flex gap-1 wrap">
                                <button
                                  type="button"
                                  className={`btn btn-xs ${r.status === "active" ? "btn-danger-soft" : "btn-success"}`}
                                  disabled={Boolean(busy)}
                                  onClick={() => riderAction({ id: r.id, action: r.status === "active" ? "suspend" : "activate" }, `rider:${r.id}`)}
                                >
                                  {r.status === "active" ? "Suspend" : "Reactivate"}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-xs"
                                  disabled={Boolean(busy)}
                                  onClick={() => {
                                    const pw = window.prompt(`New portal password for ${r.name} (min 8 chars, letter + number). Existing rider sessions will be signed out:`);
                                    if (!pw) return;
                                    riderAction({ id: r.id, action: "reset_password", password: pw }, `rider:${r.id}`);
                                  }}
                                >
                                  Reset password
                                </button>
                              </div>
                            ) : (
                              <span className="muted tiny">View only</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      ) : null}

      {riderModal ? (
        <div className="modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !riderSaving) setRiderModal(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-rider-title">
            <form onSubmit={createRider}>
              <div className="modal-head">
                <div>
                  <span className="eyebrow no-line">Logistics</span>
                  <h3 id="add-rider-title" className="serif">Add a rider.</h3>
                </div>
                <button type="button" className="drawer-close" onClick={() => !riderSaving && setRiderModal(false)} aria-label="Close">✕</button>
              </div>
              <div className="modal-body">
                {riderError ? <div className="notice danger mb-2 small">{riderError}</div> : null}
                <div className="form-grid">
                  <div className="field">
                    <label className="label" htmlFor="rid-name">Full name *</label>
                    <input id="rid-name" className="input" value={riderForm.name} onChange={(e) => setRiderForm({ ...riderForm, name: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="rid-phone">Phone *</label>
                    <input id="rid-phone" className="input" value={riderForm.phone} onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })} placeholder="024 555 0123" required />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="rid-email">Email (portal sign-in) *</label>
                    <input id="rid-email" className="input" type="email" value={riderForm.email} onChange={(e) => setRiderForm({ ...riderForm, email: e.target.value })} required />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="rid-pw">Temporary password *</label>
                    <input id="rid-pw" className="input" value={riderForm.password} onChange={(e) => setRiderForm({ ...riderForm, password: e.target.value })} placeholder="Min 8 chars, letter + number" required />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="rid-vehicle">Vehicle</label>
                    <input id="rid-vehicle" className="input" value={riderForm.vehicle} onChange={(e) => setRiderForm({ ...riderForm, vehicle: e.target.value })} placeholder="e.g. Motorbike · GT-1234-24" />
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="rid-zone">Zone / base</label>
                    <input id="rid-zone" className="input" value={riderForm.zone} onChange={(e) => setRiderForm({ ...riderForm, zone: e.target.value })} placeholder="e.g. East Legon" />
                  </div>
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label className="label" htmlFor="rid-notes">Notes</label>
                  <input id="rid-notes" className="input" value={riderForm.notes} onChange={(e) => setRiderForm({ ...riderForm, notes: e.target.value })} placeholder="Optional internal notes" />
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setRiderModal(false)} disabled={riderSaving}>Cancel</button>
                <button type="submit" className="btn btn-sm" disabled={riderSaving}>{riderSaving ? "Adding…" : "Add rider"}</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
