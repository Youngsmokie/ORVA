"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, formatDateTime, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";
import { Stars } from "@/components/Icons";
import { useToast } from "@/components/Providers";

type Payload = {
  customer: {
    id: string; name: string; email: string; phone: string | null; status: string; isGuest: boolean; emailVerified: boolean;
    createdAt: string; lastLoginAt: string | null; paidOrders: number; lifetimeMinor: number;
  };
  orders: { id: string; orderNumber: string; status: string; paymentStatus: string; totalMinor: number; amountPaidMinor: number; amountRefundedMinor: number; placedAt: string; paidAt: string | null }[];
  addresses: any[];
  reviews: { id: string; rating: number; title: string | null; body: string; status: string; createdAt: string; productName: string; productId: string }[];
  conversations: { id: string; subject: string; status: string; mode: string; lastMessageAt: string; createdAt: string }[];
};

export default function AdminCustomerDetailPage() {
  const params = useParams<{ id: string }>();
  const id = String(params.id);
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api<Payload>(`/api/admin/customers/${id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this customer.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
    api<{ admin: { role: string } | null }>("/api/admin/auth")
      .then((r) => setCanManage(r.admin ? ["super_admin", "admin"].includes(r.admin.role) : false))
      .catch(() => setCanManage(false));
  }, [load]);

  async function toggleStatus() {
    if (!data) return;
    const next = data.customer.status === "active" ? "suspended" : "active";
    if (!window.confirm(next === "suspended" ? "Suspend this customer? They will be signed out everywhere and unable to sign in or place new orders." : "Reactivate this customer account?")) return;
    setBusy(true);
    try {
      const res = await api<{ message: string }>(`/api/admin/customers/${id}`, { method: "PATCH", json: { action: "status", status: next } });
      toast(res.message, "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the customer.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading customer…</div>;
  if (error || !data) {
    return (
      <div className="error-block">
        {error || "Customer not found."}{" "}
        <Link href="/admin/customers" className="btn-link">
          Back to customers
        </Link>
      </div>
    );
  }
  const c = data.customer;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Customer record</span>
          <h1 className="serif">{c.name || "Guest customer"}</h1>
          <div className="flex gap-2 wrap items-center" style={{ marginTop: 4 }}>
            <span className={`badge badge-${c.status === "active" ? "success" : "danger"}`}>{c.status}</span>
            <span className={`badge badge-${c.isGuest ? "muted" : "navy"}`}>{c.isGuest ? "Guest checkout" : "Registered account"}</span>
            {!c.isGuest ? <span className={`badge badge-${c.emailVerified ? "success" : "warn"}`}>{c.emailVerified ? "Email verified" : "Email unverified"}</span> : null}
          </div>
        </div>
        <div className="flex gap-2 wrap">
          <button type="button" className="btn btn-outline btn-sm" onClick={load}>
            Refresh
          </button>
          <Link href="/admin/customers" className="btn btn-outline btn-sm">
            ← All customers
          </Link>
        </div>
      </div>

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Orders
            </h2>
            {data.orders.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No orders yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Status</th>
                      <th>Payment</th>
                      <th className="num">Total</th>
                      <th className="num">Paid</th>
                      <th className="num">Refunded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <Link href={`/admin/orders/${o.id}`} style={{ textDecoration: "underline", fontWeight: 600 }}>
                            {o.orderNumber}
                          </Link>
                          <span className="muted tiny" style={{ display: "block" }}>{formatDate(o.placedAt)}</span>
                        </td>
                        <td>
                          <span className={`badge badge-${badgeTone(o.status)}`}>{ORDER_STATUS_LABEL[o.status as keyof typeof ORDER_STATUS_LABEL] || o.status}</span>
                        </td>
                        <td>
                          <span className={`badge badge-${badgeTone(o.paymentStatus)}`}>{PAYMENT_STATUS_LABEL[o.paymentStatus as keyof typeof PAYMENT_STATUS_LABEL] || o.paymentStatus}</span>
                        </td>
                        <td className="num">{formatMoney(o.totalMinor)}</td>
                        <td className="num">{formatMoney(o.amountPaidMinor)}</td>
                        <td className="num">{o.amountRefundedMinor ? `−${formatMoney(o.amountRefundedMinor)}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Reviews
            </h2>
            {data.reviews.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>This customer hasn&apos;t reviewed any products yet.</p>
            ) : (
              data.reviews.map((r) => (
                <div key={r.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="flex items-center gap-2 wrap">
                    <Stars value={r.rating} />
                    <strong className="small">{r.title || "Review"}</strong>
                    <span className="muted tiny">on {r.productName}</span>
                    <span className={`badge badge-${r.status === "published" ? "success" : "muted"}`}>{r.status}</span>
                  </div>
                  <p className="small" style={{ margin: "5px 0 0" }}>{r.body}</p>
                  <span className="muted tiny">{formatDate(r.createdAt)}</span>
                </div>
              ))
            )}
          </section>

          <section className="panel card-pad">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Support conversations
            </h2>
            {data.conversations.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No support conversations linked to this customer.</p>
            ) : (
              data.conversations.map((cv) => (
                <div key={cv.id} className="flex between items-center gap-2" style={{ padding: "9px 0", borderBottom: "1px solid var(--line)" }}>
                  <div>
                    <strong className="small">{cv.subject || "Support chat"}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>Last message {formatDateTime(cv.lastMessageAt)} · {cv.mode === "human" ? "human agent" : "AI assistant"}</span>
                  </div>
                  <Link href={`/admin/support?c=${cv.id}`} className="btn btn-outline btn-sm">
                    Open
                  </Link>
                </div>
              ))
            )}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Contact &amp; activity
            </h2>
            <p className="small" style={{ lineHeight: 1.8, margin: 0 }}>
              <strong>Email:</strong> {c.email}
              <br />
              <strong>Phone:</strong> {c.phone || "—"}
              <br />
              <strong>Joined:</strong> {formatDateTime(c.createdAt)}
              <br />
              <strong>Last sign in:</strong> {c.lastLoginAt ? formatDateTime(c.lastLoginAt) : "—"}
              <br />
              <strong>Paid orders:</strong> {c.paidOrders}
              <br />
              <strong>Lifetime spend (net):</strong> {formatMoney(c.lifetimeMinor)}
            </p>
          </section>

          {canManage ? (
            <section className="card summary-card mb-2">
              <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
                Account access
              </h2>
              <p className="muted small" style={{ marginTop: 0 }}>
                {c.status === "active"
                  ? "Suspending a customer signs them out of all sessions and blocks new sign-ins and checkouts."
                  : "Reactivating restores sign-in and checkout for this customer."}
              </p>
              <button type="button" className={`btn btn-sm btn-block ${c.status === "active" ? "btn-danger-soft" : "btn-success"}`} onClick={toggleStatus} disabled={busy}>
                {busy ? "Updating…" : c.status === "active" ? "Suspend customer" : "Reactivate customer"}
              </button>
            </section>
          ) : null}

          <section className="card summary-card">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Addresses
            </h2>
            {data.addresses.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>No saved addresses.</p>
            ) : (
              data.addresses.map((a: any) => (
                <p key={a.id} className="small" style={{ margin: "0 0 10px", lineHeight: 1.6 }}>
                  {a.isDefault ? <span className="badge badge-gold" style={{ marginRight: 6 }}>Default</span> : null}
                  {a.label ? <strong>{a.label} · </strong> : null}
                  {a.fullName || [a.firstName, a.lastName].filter(Boolean).join(" ")}
                  <br />
                  {[a.line1, a.line2].filter(Boolean).join(", ")}
                  <br />
                  {[a.city, a.region].filter(Boolean).join(", ")} {a.postalCode || ""}
                  <br />
                  {a.country || "Ghana"}
                  {a.phone ? ` · ${a.phone}` : ""}
                </p>
              ))
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
