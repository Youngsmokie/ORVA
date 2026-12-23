import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { resolveCart, getCartDTO } from "@/lib/server/cart";
import { listAddresses } from "@/lib/server/account";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getPublicSettings } from "@/lib/server/settings";
import { CheckoutClient } from "@/components/store/CheckoutClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Secure Checkout",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const db = await getDb();
  const [identity, customer, settings] = await Promise.all([resolveCart(db, { createIfMissing: false }), getCurrentCustomer(), getPublicSettings(db)]);
  const cart = identity ? await getCartDTO(db, identity.cartId) : null;
  const addresses = customer ? await listAddresses(db, customer.id) : [];

  if (!cart || cart.items.length === 0) {
    return (
      <>
        <section className="page-hero">
          <div className="container">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link href="/">Home</Link> <span>/</span> <Link href="/cart">Bag</Link> <span>/</span> <span>Checkout</span>
            </nav>
            <h1 style={{ marginTop: 18 }}>Checkout.</h1>
          </div>
        </section>
        <div className="container section">
          <div className="empty-state">
            <h3>Your bag is empty</h3>
            <p>Add a few pieces you love, then come back here to check out securely.</p>
            <Link href="/shop" className="btn btn-sm">
              Browse the shop <span className="arrow">→</span>
            </Link>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <Link href="/cart">Bag</Link> <span>/</span> <span>Checkout</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>Checkout.</h1>
          <p>Almost there — confirm your details and pay securely with Paystack.</p>
        </div>
      </section>

      <div className="container section">
        {cart.hasUnavailable ? (
          <div className="notice danger mb-2" role="alert">
            Some items in your bag are no longer available. <Link href="/cart" style={{ textDecoration: "underline" }}>Review your bag</Link> before checking out.
          </div>
        ) : null}
        <CheckoutClient
          cart={{
            items: cart.items.map((i) => ({
              id: i.id,
              name: i.name,
              imageUrl: i.imageUrl,
              variantLabel: i.variantLabel,
              quantity: i.quantity,
              unitPriceMinor: i.unitPriceMinor,
              lineTotalMinor: i.lineTotalMinor,
              vendorName: i.vendorName,
            })),
            itemCount: cart.itemCount,
            subtotalMinor: cart.subtotalMinor,
            deliveryFeeMinor: cart.deliveryFeeMinor,
            freeDeliveryThresholdMinor: cart.freeDeliveryThresholdMinor,
            freeDeliveryRemainingMinor: cart.freeDeliveryRemainingMinor,
            taxMinor: cart.taxMinor,
            totalMinor: cart.totalMinor,
            hasUnavailable: cart.hasUnavailable,
          }}
          addresses={addresses}
          customer={customer ? { firstName: customer.first_name, lastName: customer.last_name, email: customer.email, phone: customer.phone || "" } : null}
          pickupEnabled={Boolean(settings.commerce.pickupEnabled)}
          deliveryNote={settings.commerce.standardDeliveryNote || ""}
          deliveryEstimate={settings.commerce.deliveryEstimate || ""}
          regionSurcharges={settings.commerce.regionDeliverySurcharges}
        />
      </div>
    </>
  );
}
