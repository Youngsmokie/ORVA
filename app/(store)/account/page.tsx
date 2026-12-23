import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCurrentCustomer } from "@/lib/server/auth";
import { formatMoney, formatDate, ORDER_STATUS_LABEL, badgeTone } from "@/lib/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My Account", robots: { index: false, follow: false } };

export default async function AccountOverviewPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?next=/account");
  const db = await getDb();
  const [orders, stats, addr, wish, rev] = await Promise.all([
    db.query("SELECT id, order_number, status, payment_status, total_minor, placed_at FROM orders WHERE customer_id = $1 ORDER BY placed_at DESC LIMIT 4", [customer.id]),
    db.query(
      `SELECT count(*)::int AS orders,
              COALESCE(SUM(amount_paid_minor),0)::bigint AS spent,
              count(*) FILTER (WHERE status IN ('paid','processing','shipped'))::int AS active
       FROM orders WHERE customer_id = $1`,
      [customer.id],
    ),
    db.query("SELECT count(*)::int AS c FROM customer_addresses WHERE customer_id = $1", [customer.id]),
    db.query("SELECT count(*)::int AS c FROM wishlists WHERE customer_id = $1", [customer.id]),
    db.query("SELECT count(*)::int AS c FROM reviews WHERE customer_id = $1", [customer.id]),
  ]);
  const s = stats.rows[0] || {};
  const cards = [
    { label: "Orders placed", value: Number(s.orders || 0), href: "/account/orders" },
    { label: "Active orders", value: Number(s.active || 0), href: "/account/orders" },
    { label: "Total spent", value: formatMoney(Number(s.spent || 0)), href: "/account/orders" },
    { label: "Wishlist items", value: Number(wish.rows[0]?.c || 0), href: "/account/wishlist" },
    { label: "Saved addresses", value: Number(addr.rows[0]?.c || 0), href: "/account/addresses" },
    { label: "Reviews written", value: Number(rev.rows[0]?.c || 0), href: "/account/orders" },
  ];

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">My account</span>
          <h1 className="serif">Hello, {customer.first_name}.</h1>
          <p className="muted small">Track orders, manage addresses and keep your details up to date.</p>
        </div>
        <Link href="/shop" className="btn btn-sm">
          Continue shopping <span className="arrow">→</span>
        </Link>
      </div>

      {!customer.email_verified_at ? (
        <div className="notice warn mb-2">
          Your email address isn&apos;t verified yet.{" "}
          <Link href="/verify-email" style={{ textDecoration: "underline", fontWeight: 600 }}>
            Verify your email
          </Link>{" "}
          to keep your account secure and receive order updates.
        </div>
      ) : null}

      <div className="stat-grid">
        {cards.map((c) => (
          <Link key={c.label} href={c.href} className="stat-card" style={{ textDecoration: "none", color: "inherit" }}>
            <span className="stat-label">{c.label}</span>
            <strong className="stat-value">{c.value}</strong>
          </Link>
        ))}
      </div>

      <div className="panel card-pad mt-3">
        <div className="panel-head">
          <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
            Recent orders
          </h2>
          <Link href="/account/orders" className="btn-link small">
            View all orders
          </Link>
        </div>
        {orders.rows.length === 0 ? (
          <p className="muted small" style={{ marginBottom: 0 }}>
            You haven&apos;t placed any orders yet.{" "}
            <Link href="/shop" style={{ textDecoration: "underline" }}>
              Explore the shop
            </Link>
            .
          </p>
        ) : (
          <div className="table-wrap mt-2">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Placed</th>
                  <th>Status</th>
                  <th className="num">Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.rows.map((o) => (
                  <tr key={o.id}>
                    <td className="strong">{o.order_number}</td>
                    <td>{formatDate(o.placed_at)}</td>
                    <td>
                      <span className={`badge badge-${badgeTone(o.status)}`}>{ORDER_STATUS_LABEL[o.status as keyof typeof ORDER_STATUS_LABEL] || o.status}</span>
                    </td>
                    <td className="num">{formatMoney(Number(o.total_minor))}</td>
                    <td className="right">
                      <Link href={`/account/orders/${o.id}`} className="btn btn-outline btn-sm">
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
