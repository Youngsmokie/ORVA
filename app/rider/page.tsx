"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { formatDateTime, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Rider = { id: string; name: string; phone: string; email: string | null; vehicle: string | null; zone: string | null };
type Delivery = {
  id: string; orderId: string; orderNumber: string; orderStatus: string; status: string; deliveryType: string;
  recipientName: string; recipientPhone: string; addressText: string; region: string; notes: string;
  assignedAt: string | null; pickedUpAt: string | null; deliveredAt: string | null; failureReason: string;
};
type Payload = { rider: Rider; deliveries: Delivery[] };

const STATUS_LABEL: Record<string, string> = {
  unassigned: "Unassigned", assigned: "Assigned", picked_up: "Picked up", in_transit: "In transit",
  delivered: "Delivered", failed: "Failed", cancelled: "Cancelled",
};

const NEXT_ACTIONS: Record<string, { action: string; label: string; tone: string }[]> = {
  assigned: [
    { action: "picked_up", label: "Mark picked up", tone: "btn-success" },
    { action: "failed", label: "Report failed attempt", tone: "btn-danger-soft" },
  ],
  picked_up: [
    { action: "in_transit", label: "Mark in transit", tone: "btn-success" },
    { action: "delivered", label: "Mark delivered", tone: "btn-success" },
    { action: "failed", label: "Report failed attempt", tone: "btn-danger-soft" },
  ],
  in_transit: [
    { action: "delivered", label: "Mark delivered", tone: "btn-success" },
    { action: "failed", label: "Report failed attempt", tone: "btn-danger-soft" },
  ],
};

export default function RiderDashboardPage() {
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<Payload>("/api/rider/deliveries"));
    } catch (err) {
      const status = (err as any)?.status;
      if (status === 401) {
        router.replace("/rider/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load your deliveries.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(delivery: Delivery, action: string) {
    let reason: string | undefined;
    if (action === "failed") {
      const entered = window.prompt("What went wrong? (required — e.g. customer unreachable, wrong address)");
      if (!entered) return;
      reason = entered;
    } else if (!window.confirm(`${STATUS_LABEL[action] || action} for order ${delivery.orderNumber}?`)) {
      return;
    }
    setBusy(`${delivery.id}:${action}`);
    try {
      const res = await api<{ message?: string }>("/api/rider/deliveries", { method: "POST", json: { deliveryId: delivery.id, action, reason } });
      toast(res.message || "Delivery updated.", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the delivery.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function logout() {
    try {
      await api("/api/rider/auth", { method: "POST", json: { action: "logout" } });
    } catch {
      /* ignore */
    }
    router.push("/rider/login");
    router.refresh();
  }

  if (loading && !data) return <div className="loading-block" style={{ minHeight: "60vh" }}><span className="spinner" /> Loading your deliveries…</div>;
  if (error || !data) {
    return (
      <div className="container" style={{ padding: "48px 16px" }}>
        <div className="error-block">
          {error || "Could not load your deliveries."}{" "}
          <button type="button" className="btn-link" onClick={load}>Retry</button>
        </div>
      </div>
    );
  }

  const active = data.deliveries.filter((d) => !["delivered", "failed", "cancelled"].includes(d.status));
  const history = data.deliveries.filter((d) => ["delivered", "failed", "cancelled"].includes(d.status));

  return (
    <div style={{ background: "var(--cream)", minHeight: "100vh", paddingBottom: 48 }}>
      <header style={{ background: "var(--navy)", color: "var(--cream)", padding: "16px 0" }}>
        <div className="container flex between items-center wrap gap-2">
          <div>
            <div className="logo" style={{ color: "var(--cream)", fontSize: "1.5rem" }}>ORVA<span style={{ color: "var(--gold)" }}>.</span> <span className="tiny" style={{ letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.7 }}>Rider portal</span></div>
            <span className="tiny" style={{ opacity: 0.75 }}>{data.rider.name} · {data.rider.phone}{data.rider.vehicle ? ` · ${data.rider.vehicle}` : ""}{data.rider.zone ? ` · ${data.rider.zone}` : ""}</span>
          </div>
          <div className="flex gap-2 items-center">
            <button type="button" className="btn btn-outline-light btn-sm" onClick={load} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
            <button type="button" className="btn btn-light btn-sm" onClick={logout}>Sign out</button>
          </div>
        </div>
      </header>

      <main className="container" style={{ paddingTop: 28 }}>
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-label">Active deliveries</div>
            <strong className="stat-value">{active.length}</strong>
            <div className="stat-sub">Assigned to you right now</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Completed</div>
            <strong className="stat-value">{data.deliveries.filter((d) => d.status === "delivered").length}</strong>
            <div className="stat-sub">Marked delivered</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Needs attention</div>
            <strong className="stat-value">{data.deliveries.filter((d) => d.status === "failed").length}</strong>
            <div className="stat-sub">Failed attempts reported</div>
          </div>
        </div>

        <h2 className="serif" style={{ fontWeight: 500, margin: "24px 0 12px" }}>Your deliveries</h2>
        {active.length === 0 ? (
          <div className="empty-state">
            <h3>No active deliveries</h3>
            <p>When ORVA operations assigns a delivery to you it appears here with the recipient, address and next steps.</p>
          </div>
        ) : (
          <div className="grid-2">
            {active.map((d) => (
              <div key={d.id} className="panel card-pad">
                <div className="flex between items-start wrap gap-2 mb-2">
                  <div>
                    <span className="eyebrow no-line">{d.deliveryType === "pickup" ? "Pickup" : "Delivery"} · {formatDateTime(d.assignedAt || d.deliveredAt)}</span>
                    <h3 className="serif" style={{ margin: "2px 0 0", fontWeight: 500 }}>Order <span className="order-code">{d.orderNumber}</span></h3>
                  </div>
                  <span className={`badge badge-${d.status === "assigned" ? "info" : "warn"}`}>{STATUS_LABEL[d.status] || d.status}</span>
                </div>
                <p className="small" style={{ margin: "0 0 6px" }}>
                  <strong>{d.recipientName || "Customer"}</strong>
                  {d.recipientPhone ? (
                    <>
                      {" · "}
                      <a href={`tel:${d.recipientPhone.replace(/[^\d+]/g, "")}`} style={{ textDecoration: "underline" }}>{d.recipientPhone}</a>
                    </>
                  ) : null}
                  <br />
                  {d.addressText || "Address not provided"}
                  {d.region ? <span className="muted"> · {d.region}</span> : null}
                </p>
                {d.notes ? <p className="muted small" style={{ whiteSpace: "pre-line" }}>{d.notes}</p> : null}
                <div className="flex gap-2 wrap" style={{ marginTop: 12 }}>
                  {(NEXT_ACTIONS[d.status] || []).map((a) => (
                    <button key={a.action} type="button" className={`btn btn-sm ${a.tone}`} disabled={Boolean(busy)} onClick={() => act(d, a.action)}>
                      {busy === `${d.id}:${a.action}` ? "Saving…" : a.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {history.length > 0 ? (
          <>
            <h2 className="serif" style={{ fontWeight: 500, margin: "30px 0 12px" }}>History</h2>
            <div className="table-wrap panel" style={{ padding: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Recipient / address</th>
                    <th>Outcome</th>
                    <th>Completed</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((d) => (
                    <tr key={d.id}>
                      <td className="small"><span className="order-code">{d.orderNumber}</span></td>
                      <td className="small">{d.recipientName || "Customer"}<span className="muted tiny" style={{ display: "block" }}>{d.addressText}</span></td>
                      <td>
                        <span className={`badge badge-${badgeTone(d.status)}`}>{STATUS_LABEL[d.status] || d.status}</span>
                        {d.failureReason ? <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>{d.failureReason}</span> : null}
                      </td>
                      <td className="small">{formatDateTime(d.deliveredAt || d.assignedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
