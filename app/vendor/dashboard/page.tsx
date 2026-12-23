"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, formatDateTime, FULFILMENT_STATUS_LABEL, badgeTone, ORDER_STATUS_LABEL } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Dash = {
  vendor: { id: string; businessName: string; slug: string; email: string; status: string };
  stats: { earnings: number; revenueGross: number; commission: number; paidOrders: number; paidOrders30d: number; earnings30d: number; pendingOrders: number; completedOrders: number; totalProducts: number; pendingReview: number };
  orders: any[];
  products: any[];
  lowStock: { id: string; name: string; stock: number; threshold: number }[];
  reviews: any[];
  notifications: any[];
  subaccount: any;
  payouts: any[];
};
type Me = {
  vendor: { ownerName: string; businessName: string; email: string; status: string; statusNote: string | null; description: string; phone: string; location: string; businessCategory: string; commissionRate: number | null; emailVerified?: boolean };
  history: { status: string; note: string | null; actorType: string; createdAt: string }[];
};

export default function VendorDashboardPage() {
  const toast = useToast();
  const [data, setData] = useState<Dash | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [supply, setSupply] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const m = await api<Me>("/api/vendor");
      setMe(m);
      if (m.vendor.status === "approved") {
        const d = await api<Dash>("/api/vendor/dashboard");
        setData(d);
      } else {
        setData(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function sendSupply(e: React.FormEvent) {
    e.preventDefault();
    if (supply.trim().length < 5) return toast("Please add a few more details for the partnerships team.", "info");
    setBusy(true);
    try {
      const res = await api<{ message: string }>("/api/vendor", { method: "POST", json: { action: "supply_info", message: supply } });
      toast(res.message, "success");
      setSupply("");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not send your information.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function markRead(id?: string) {
    try {
      await api("/api/notifications?audience=vendor", { method: "PATCH", json: id ? { id } : { all: true } });
      setData((d) => (d ? { ...d, notifications: d.notifications.map((n) => (id ? (n.id === id ? { ...n, read: true } : n) : { ...n, read: true })) } : d));
    } catch {
      /* ignore */
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading your dashboard…</div>;
  if (error) {
    return (
      <div className="error-block">
        {error}{" "}
        <button type="button" className="btn-link" onClick={load}>
          Retry
        </button>
      </div>
    );
  }
  if (!me) return null;

  /* ------------------------------------------------------ pending / other --- */
  if (me.vendor.status !== "approved") {
    const copy: Record<string, { title: string; body: string; tone: string }> = {
      pending: {
        tone: "warn",
        title: "Your application is under review",
        body: "Thanks for applying to sell on ORVA. Our partnerships team is reviewing your store details. We may reach out for more information or documents — you can add anything they need below. You'll be notified once there's an update.",
      },
      more_info: {
        tone: "warn",
        title: "We need a little more information",
        body: "Our partnerships team has asked for more details before we can finish reviewing your store. Please read the note below and send what's needed (you can also upload documents from Store & profile).",
      },
      rejected: {
        tone: "danger",
        title: "Your application wasn't approved",
        body: "Unfortunately we can't approve your store at this time. You can read the reviewer's note below. If you believe this was a mistake or your circumstances change, reply below and our team will take another look.",
      },
      suspended: {
        tone: "danger",
        title: "Your vendor account is suspended",
        body: "Selling tools are paused while our team reviews your account. Please read the note below; reply below with any information that can help resolve this.",
      },
    };
    const c = copy[me.vendor.status] || copy.pending;
    return (
      <>
        <div className="page-title-row">
          <div>
            <span className="eyebrow">Vendor portal</span>
            <h1 className="serif">{me.vendor.businessName}</h1>
            <p className="muted small">Application status</p>
          </div>
        </div>
        <div className={`notice ${c.tone === "danger" ? "danger" : "warn"} mb-2`}>
          <strong>{c.title}.</strong> {c.body}
        </div>
        {me.vendor.statusNote ? (
          <div className="panel card-pad mb-2">
            <span className="eyebrow no-line">Note from the ORVA team</span>
            <p style={{ margin: "8px 0 0" }}>{me.vendor.statusNote}</p>
          </div>
        ) : null}

        <div className="checkout-grid">
          <section className="panel card-pad">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Send the partnerships team more information
            </h2>
            <p className="muted small">Provide any details we&apos;ve asked for, clarify documents, or update us on your application.</p>
            <form onSubmit={sendSupply}>
              <div className="field">
                <label className="label" htmlFor="sup-msg">
                  Your message
                </label>
                <textarea id="sup-msg" className="input" rows={5} value={supply} onChange={(e) => setSupply(e.target.value)} maxLength={3000} required placeholder="e.g. Our business registration number is… / Here's more about the products we make…" />
              </div>
              <button type="submit" className="btn" disabled={busy}>
                {busy ? "Sending…" : "Send to ORVA partnerships"}
              </button>
            </form>
          </section>

          <aside className="card summary-card">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Your application
            </h2>
            <p className="small" style={{ margin: "0 0 8px" }}>
              <strong>{me.vendor.businessName}</strong>
              <br />
              {me.vendor.businessCategory}
              <br />
              {me.vendor.location}
              <br />
              {me.vendor.email} · {me.vendor.phone}
            </p>
            <p className="muted small">{me.vendor.description}</p>
            <Link href="/vendor/dashboard/store" className="btn btn-outline btn-sm btn-block">
              Edit profile & upload documents
            </Link>
            <h3 className="serif" style={{ fontSize: "1.3rem", fontWeight: 500, margin: "20px 0 8px" }}>
              Application history
            </h3>
            <div className="timeline">
              {me.history.map((h, i) => (
                <div key={i} className="timeline-item">
                  <span className="dot" />
                  <div>
                    <strong className="small" style={{ textTransform: "capitalize" }}>{h.status.replace("_", " ")}</strong>
                    <span className="muted tiny" style={{ display: "block" }}>{formatDateTime(h.createdAt)}</span>
                    {h.note ? <p className="small" style={{ margin: "3px 0 0" }}>{h.note}</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </>
    );
  }

  /* ------------------------------------------------------------ approved --- */
  if (!data) return null;
  const s = data.stats;
  const unread = data.notifications.filter((n) => !n.read).length;
  const cards = [
    { label: "Net earnings", value: formatMoney(s.earnings), sub: `${formatMoney(s.earnings30d)} in the last 30 days` },
    { label: "Gross sales", value: formatMoney(s.revenueGross), sub: `${formatMoney(s.commission)} ORVA commission` },
    { label: "Paid orders", value: String(s.paidOrders), sub: `${s.paidOrders30d} in the last 30 days` },
    { label: "Awaiting fulfilment", value: String(s.pendingOrders), sub: `${s.completedOrders} delivered to date` },
  ];

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Overview</span>
          <h1 className="serif">Welcome back, {me.vendor.businessName}.</h1>
          <p className="muted small">A live view of your store — every figure comes straight from your orders, products and payouts.</p>
        </div>
        <Link href="/vendor/dashboard/products/new" className="btn btn-sm">
          + Add product
        </Link>
      </div>

      {!me.vendor.emailVerified ? (
        <div className="notice warn mb-2 small">
          <strong>Verify your business email.</strong> Ask for a new link from{" "}
          <Link href="/vendor/verify-email" style={{ textDecoration: "underline" }}>
            the vendor email verification page
          </Link>{" "}
          so you don&apos;t miss order updates.
        </div>
      ) : null}

      {s.pendingReview > 0 ? (
        <div className="notice warn mb-2 small">
          <strong>{s.pendingReview} listing{s.pendingReview === 1 ? " is" : "s are"} awaiting ORVA approval.</strong> New and edited listings are reviewed before they appear in the shop.{" "}
          <Link href="/vendor/dashboard/products" style={{ textDecoration: "underline" }}>
            View products
          </Link>
        </div>
      ) : null}

      {!data.subaccount ? (
        <div className="notice warn mb-2 small">
          <strong>Payout account not set up yet.</strong> Add your settlement bank details in{" "}
          <Link href="/vendor/dashboard/store" style={{ textDecoration: "underline" }}>
            Store &amp; profile
          </Link>{" "}
          so ORVA can create your Paystack subaccount for split payouts.
        </div>
      ) : data.subaccount.isMock ? (
        <div className="notice mt-0 mb-2 small">
          Payout account: <strong>{data.subaccount.code}</strong> is a local mock subaccount (Paystack keys not configured). No real payouts will be made.
        </div>
      ) : data.subaccount.status !== "active" || !data.subaccount.isVerified ? (
        <div className="notice warn mb-2 small">
          Payout account status: <strong>{data.subaccount.status || "pending"}</strong>{data.subaccount.lastError ? ` — ${data.subaccount.lastError}` : ""}. Payouts begin once the subaccount is verified.
        </div>
      ) : null}

      <div className="stat-grid">
        {cards.map((c) => (
          <div key={c.label} className="stat-card">
            <span className="stat-label">{c.label}</span>
            <strong className="stat-value">{c.value}</strong>
            <span className="stat-sub">{c.sub}</span>
          </div>
        ))}
      </div>

      <div className="checkout-grid mt-3">
        <div>
          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Recent orders
              </h2>
              <Link href="/vendor/dashboard/orders" className="btn-link small">
                All orders
              </Link>
            </div>
            {data.orders.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                No paid orders yet. When a shopper pays for one of your products, the order appears here for fulfilment.
              </p>
            ) : (
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Fulfilment</th>
                      <th className="num">Your share</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.slice(0, 5).map((o) => (
                      <tr key={o.fulfilmentId}>
                        <td>
                          <strong>{o.orderNumber}</strong>
                          <span className="muted tiny" style={{ display: "block" }}>{formatDate(o.placedAt)}</span>
                        </td>
                        <td>{o.customerName}</td>
                        <td>
                          <span className={`badge badge-${badgeTone(o.fulfilmentStatus)}`}>{FULFILMENT_STATUS_LABEL[o.fulfilmentStatus as keyof typeof FULFILMENT_STATUS_LABEL] || o.fulfilmentStatus}</span>
                        </td>
                        <td className="num">{formatMoney(o.vendorEarnMinor)}</td>
                        <td className="right">
                          <Link href={`/vendor/dashboard/orders/${o.orderId}`} className="btn btn-outline btn-sm">
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel card-pad mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Low stock
              </h2>
              <Link href="/vendor/dashboard/products" className="btn-link small">
                Manage products
              </Link>
            </div>
            {data.lowStock.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                All published products are above their low-stock threshold.
              </p>
            ) : (
              <div className="table-wrap mt-2">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">Stock left</th>
                      <th className="num">Threshold</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.lowStock.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/vendor/dashboard/products/${p.id}`} style={{ textDecoration: "underline" }}>
                            {p.name}
                          </Link>
                        </td>
                        <td className="num">
                          <span className={`badge badge-${p.stock === 0 ? "danger" : "warn"}`}>{p.stock}</span>
                        </td>
                        <td className="num muted">{p.threshold}</td>
                        <td className="right">
                          <Link href={`/vendor/dashboard/products/${p.id}`} className="btn btn-outline btn-sm">
                            Restock
                          </Link>
                        </td>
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
                Latest reviews
              </h2>
              <Link href="/vendor/dashboard/reviews" className="btn-link small">
                All reviews
              </Link>
            </div>
            {data.reviews.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                No reviews yet. Verified customers can review your products after delivery.
              </p>
            ) : (
              data.reviews.slice(0, 3).map((r) => (
                <div key={r.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="flex items-center gap-2 wrap">
                    <span className="badge badge-gold">{r.rating} ★</span>
                    <strong className="small">{r.title || r.productName}</strong>
                    <span className="muted tiny">on {r.productName}</span>
                    {r.vendorReply ? <span className="badge badge-success">Replied</span> : <span className="badge badge-warn">Needs reply</span>}
                  </div>
                  <p className="muted small" style={{ margin: "4px 0 0" }}>
                    {r.body}
                  </p>
                </div>
              ))
            )}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Notifications
              </h2>
              {unread > 0 ? (
                <button type="button" className="btn-link small" onClick={() => markRead()}>
                  Mark all read
                </button>
              ) : null}
            </div>
            {data.notifications.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>
                You&apos;re all caught up. Order and approval updates will appear here.
              </p>
            ) : (
              data.notifications.slice(0, 6).map((n) => (
                <div key={n.id} style={{ padding: "9px 0", borderBottom: "1px solid var(--line)", opacity: n.read ? 0.65 : 1 }}>
                  <div className="flex between gap-2">
                    <strong className="small">{n.title}</strong>
                    {!n.read ? <span className="badge badge-gold">New</span> : null}
                  </div>
                  <p className="muted tiny" style={{ margin: "2px 0" }}>{n.body}</p>
                  <div className="flex between items-center">
                    <span className="muted tiny">{formatDateTime(n.createdAt)}</span>
                    <span className="flex gap-2">
                      {n.link ? (
                        <Link href={n.link.replace(/^\/vendor/, "/vendor/dashboard")} className="btn-link tiny">
                          Open
                        </Link>
                      ) : null}
                      {!n.read ? (
                        <button type="button" className="btn-link tiny" onClick={() => markRead(n.id)}>
                          Mark read
                        </button>
                      ) : null}
                    </span>
                  </div>
                </div>
              ))
            )}
            <Link href="/vendor/dashboard/notifications" className="btn btn-outline btn-sm btn-block mt-2">
              View all notifications
            </Link>
          </section>

          <section className="card summary-card">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Commission &amp; payouts
            </h2>
            <p className="small" style={{ marginTop: 0 }}>
              Commission on your sales:{" "}
              <strong>{me.vendor.commissionRate !== null ? `${me.vendor.commissionRate}%` : "ORVA standard marketplace rate"}</strong>.
            </p>
            <p className="muted small">
              {data.subaccount ? (
                <>
                  Paystack subaccount: <strong>{data.subaccount.code}</strong>
                  <br />
                  Status: <span className={`badge badge-${data.subaccount.status === "active" ? "success" : "warn"}`}>{data.subaccount.isMock ? "mock mode" : data.subaccount.status || "pending"}</span>
                  {data.subaccount.accountLast4 ? <> · Account ••••{data.subaccount.accountLast4}</> : null}
                </>
              ) : (
                "No payout account yet — add settlement details in Store & profile."
              )}
            </p>
            <Link href="/vendor/dashboard/earnings" className="btn btn-outline btn-sm btn-block">
              View earnings &amp; payouts
            </Link>
          </section>
        </aside>
      </div>
      <span hidden>{ORDER_STATUS_LABEL.paid}</span>
    </>
  );
}
