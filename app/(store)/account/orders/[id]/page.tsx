import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getOrderDetail, guestCanAccessOrder } from "@/lib/server/orders";
import { OrderDetailClient } from "@/components/store/OrderDetailClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order Details", robots: { index: false, follow: false } };

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const customer = await getCurrentCustomer();
  const order = await getOrderDetail(db, id);
  if (!order) notFound();

  if (customer) {
    if (order.customerId !== customer.id) notFound();
  } else {
    // Guests can open an order with the signed guest-order cookie (set by placing the order
    // or by a successful /track lookup with order number + checkout email).
    const allowed = await guestCanAccessOrder(order.id);
    if (!allowed) {
      return (
        <>
          <div className="container section">
            <div className="empty-state">
              <h3>This order is private</h3>
              <p>Sign in with the account that placed this order, or use Track order with your order number and checkout email.</p>
              <div className="flex gap-2 wrap" style={{ justifyContent: "center" }}>
                <Link href="/login?next=/account/orders" className="btn btn-sm">
                  Sign in
                </Link>
                <Link href="/track" className="btn btn-outline btn-sm">
                  Track order
                </Link>
              </div>
            </div>
          </div>
        </>
      );
    }
  }

  return (
    <>
      <div className="container" style={{ paddingTop: 20 }}>
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link> <span>/</span>
          {customer ? (
            <>
              <Link href="/account">Account</Link> <span>/</span> <Link href="/account/orders">Orders</Link> <span>/</span>
            </>
          ) : (
            <>
              <Link href="/track">Track order</Link> <span>/</span>
            </>
          )}
          <span>{order.orderNumber}</span>
        </nav>
      </div>
      <div className="container" style={{ paddingTop: 16, paddingBottom: 40 }}>
        <OrderDetailClient initialOrder={order as any} signedIn={Boolean(customer && order.customerId === customer.id)} />
      </div>
    </>
  );
}
