"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney } from "@/lib/shared";
import { useCart, useToast } from "@/components/Providers";
import { IconTrash } from "@/components/Icons";

type Item = {
  id: string;
  productId: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  variantLabel: string | null;
  unitPriceMinor: number;
  compareAtPriceMinor: number | null;
  quantity: number;
  lineTotalMinor: number;
  stockAvailable: number;
  maxQty: number;
  available: boolean;
  unavailableReason: string | null;
  vendorName: string | null;
};
type Cart = {
  items: Item[];
  itemCount: number;
  subtotalMinor: number;
  savingsMinor: number;
  deliveryFeeMinor: number;
  freeDeliveryThresholdMinor: number;
  freeDeliveryRemainingMinor: number;
  taxMinor: number;
  totalMinor: number;
  hasUnavailable: boolean;
};

export default function CartPage() {
  const toast = useToast();
  const { setCount, bump } = useCart();
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const apply = useCallback(
    (next: Cart) => {
      setCart(next);
      setCount(Number(next.itemCount || 0));
    },
    [setCount],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ cart: Cart }>("/api/cart");
      apply(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your bag.");
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    load();
  }, [load]);

  async function setQty(item: Item, quantity: number) {
    if (quantity < 1) return remove(item);
    setBusy(item.id);
    try {
      const res = await api<{ cart: Cart }>(`/api/cart/${item.id}`, { method: "PATCH", json: { quantity } });
      apply(res.cart);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update this item.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove(item: Item) {
    setBusy(item.id);
    try {
      const res = await api<{ cart: Cart }>(`/api/cart/${item.id}`, { method: "DELETE" });
      apply(res.cart);
      bump();
      toast(`${item.name} removed from your bag.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not remove this item.", "error");
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="container">
        <div className="loading-block">
          <span className="spinner" /> Loading your bag…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container section">
        <div className="error-block">{error}</div>
        <button type="button" className="btn btn-outline btn-sm mt-2" onClick={load}>
          Try again
        </button>
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <>
        <section className="page-hero">
          <div className="container">
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <Link href="/">Home</Link> <span>/</span> <span>Bag</span>
            </nav>
            <h1 style={{ marginTop: 18 }}>Your Bag.</h1>
          </div>
        </section>
        <div className="container section">
          <div className="empty-state">
            <h3>Your bag is empty</h3>
            <p>More to discover — explore featured pieces, new arrivals and offers across our collections.</p>
            <Link href="/shop" className="btn btn-sm">
              Start shopping <span className="arrow">→</span>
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
            <Link href="/">Home</Link> <span>/</span> <span>Bag</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>Your Bag.</h1>
          <p>{cart.itemCount} item{cart.itemCount === 1 ? "" : "s"} ready for checkout.</p>
        </div>
      </section>

      <div className="container section">
        <div className="checkout-grid">
          <div>
            {cart.hasUnavailable ? (
              <div className="notice danger mb-2" role="alert">
                Some items in your bag are unavailable. Remove them or lower the quantity to continue to checkout.
              </div>
            ) : null}
            <div className="panel" style={{ padding: "8px 24px" }}>
              {cart.items.map((item) => (
                <div key={item.id} className="cart-line" style={{ gridTemplateColumns: "86px 1fr", padding: "18px 0" }}>
                  <Link href={`/product/${item.slug}`} className="cart-line-img" style={{ width: 86, height: 86, display: "block" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.imageUrl || "/images/placeholder.svg"} alt={item.name} style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 10 }} />
                  </Link>
                  <div>
                    <div className="flex between gap-2" style={{ alignItems: "flex-start" }}>
                      <div>
                        <span className="pcard-vendor">{item.vendorName || "ORVA"}</span>
                        <Link href={`/product/${item.slug}`} className="cart-line-name" style={{ display: "block" }}>
                          {item.name}
                        </Link>
                        {item.variantLabel ? <span className="cart-line-variant">{item.variantLabel}</span> : null}
                        {!item.available ? <span className="badge badge-danger" style={{ marginTop: 6 }}>{item.unavailableReason || "Unavailable"}</span> : null}
                      </div>
                      <strong className="nowrap">{formatMoney(item.available ? item.lineTotalMinor : item.unitPriceMinor * item.quantity)}</strong>
                    </div>
                    <div className="flex between items-center wrap gap-2" style={{ marginTop: 10 }}>
                      <div className="flex items-center gap-2">
                        <div className="qty">
                          <button type="button" onClick={() => setQty(item, item.quantity - 1)} disabled={busy === item.id || item.quantity <= 1} aria-label={`Decrease quantity of ${item.name}`}>
                            −
                          </button>
                          <span aria-label={`Quantity: ${item.quantity}`}>{item.quantity}</span>
                          <button type="button" onClick={() => setQty(item, item.quantity + 1)} disabled={busy === item.id || !item.available || item.quantity >= item.maxQty} aria-label={`Increase quantity of ${item.name}`}>
                            +
                          </button>
                        </div>
                        {item.available && item.quantity >= item.maxQty ? <span className="stock-note">Max available</span> : null}
                        <span className="muted small">{formatMoney(item.unitPriceMinor)} each</span>
                      </div>
                      <button type="button" className="btn-link small flex items-center gap-1" onClick={() => remove(item)} disabled={busy === item.id} aria-label={`Remove ${item.name}`}>
                        <IconTrash size={15} /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex between items-center mt-2">
              <Link href="/shop" className="btn-link small">
                ← Continue shopping
              </Link>
              <button type="button" className="btn-link small" onClick={load}>
                Refresh bag
              </button>
            </div>
          </div>

          <aside className="card summary-card">
            <h2 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500 }}>
              Order summary
            </h2>
            <div className="mt-2">
              <div className="summary-row">
                <span>Subtotal ({cart.itemCount} item{cart.itemCount === 1 ? "" : "s"})</span>
                <span className="strong">{formatMoney(cart.subtotalMinor)}</span>
              </div>
              {cart.savingsMinor > 0 ? (
                <div className="summary-row discount">
                  <span>You save</span>
                  <span>−{formatMoney(cart.savingsMinor)}</span>
                </div>
              ) : null}
              <div className="summary-row">
                <span>
                  Delivery
                  <span className="summary-sub">Standard fee · Greater Accra. Regional surcharge added at checkout.</span>
                </span>
                <span>{cart.deliveryFeeMinor === 0 ? "Free" : formatMoney(cart.deliveryFeeMinor)}</span>
              </div>
              {cart.taxMinor > 0 ? (
                <div className="summary-row">
                  <span>Tax</span>
                  <span>{formatMoney(cart.taxMinor)}</span>
                </div>
              ) : null}
              <div className="summary-row total">
                <span>Total</span>
                <span>{formatMoney(cart.totalMinor)}</span>
              </div>
            </div>

            {cart.freeDeliveryThresholdMinor > 0 ? (
              cart.freeDeliveryRemainingMinor > 0 ? (
                <p className="notice mt-2 small">
                  Add <strong>{formatMoney(cart.freeDeliveryRemainingMinor)}</strong> more to unlock free delivery.
                </p>
              ) : (
                <p className="notice success mt-2 small">You&apos;ve unlocked free delivery.</p>
              )
            ) : null}

            {cart.hasUnavailable ? (
              <p className="notice warn mt-2 small">Remove unavailable items to proceed to checkout.</p>
            ) : (
              <Link href="/checkout" className="btn btn-block mt-3">
                Proceed to checkout <span className="arrow">→</span>
              </Link>
            )}
            <p className="muted tiny mt-2" style={{ textAlign: "center" }}>
              Secure payment by Paystack · Card, Mobile Money &amp; Bank
            </p>
          </aside>
        </div>
      </div>
    </>
  );
}
