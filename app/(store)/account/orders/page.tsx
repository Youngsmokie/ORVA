import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCurrentCustomer } from "@/lib/server/auth";
import { formatMoney, formatDate, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL, badgeTone } from "@/lib/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My Orders", robots: { index: false, follow: false } };

export default async function AccountOrdersPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?next=/account/orders");
  const db = await getDb();
  const res = await db.query(
    `SELECT o.id, o.order_number, o.status, o.payment_status, o.fulfilment_type, o.total_minor, o.amount_paid_minor, o.placed_at,
            (SELECT count(*)::int FROM order_items oi WHERE oi.order_id = o.id) AS item_count
     FROM orders o WHERE o.customer_id = $1 ORDER BY o.placed_at DESC`,
    [customer.id],
  );

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Order history</span>
          <h1 className="serif">My Orders.</h1>
          <p className="muted small">Every order you&apos;ve placed on ORVA, with live payment and fulfilment status.</p>
        </div>
        <Link href="/track" className="btn btn-outline btn-sm">
          Track a guest order
        </Link>
      </div>

      {res.rows.length === 0 ? (
        <div className="empty-state">
          <h3>No orders yet</h3>
          <p>When you place an order, it will appear here with tracking updates.</p>
          <Link href="/shop" className="btn btn-sm">
            Start shopping <span className="arrow">→</span>
          </Link>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Placed</th>
                <th>Items</th>
                <th>Order status</th>
                <th>Payment</th>
                <th className="num">Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {res.rows.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.order_number}</strong>
                    <span className="muted tiny" style={{ display: "block", textTransform: "capitalize" }}>
                      {o.fulfilment_type}
                    </span>
                  </td>
                  <td>{formatDate(o.placed_at)}</td>
                  <td>{Number(o.item_count)}</td>
                  <td>
                    <span className={`badge badge-${badgeTone(o.status)}`}>{ORDER_STATUS_LABEL[o.status as keyof typeof ORDER_STATUS_LABEL] || o.status}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${badgeTone(o.payment_status)}`}>{PAYMENT_STATUS_LABEL[o.payment_status as keyof typeof PAYMENT_STATUS_LABEL] || o.payment_status}</span>
                  </td>
                  <td className="num">{formatMoney(Number(o.total_minor))}</td>
                  <td className="right">
                    <Link href={`/account/orders/${o.id}`} className="btn btn-outline btn-sm">
                      View order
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
