"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { formatMoney, type PublicSettings } from "@/lib/shared";
import { useCart, useToast } from "@/components/Providers";
import { IconBag, IconClose, IconMenu, IconMinus, IconPlus, IconSearch, IconTrash, IconUser } from "@/components/Icons";

type Cat = { id: string; name: string; slug: string };
type Props = { site: PublicSettings["site"]; categories: Cat[]; customer: { firstName: string; lastName: string } | null };

type CartData = {
  id: string;
  items: any[];
  itemCount: number;
  subtotalMinor: number;
  savingsMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  freeDeliveryThresholdMinor: number;
  freeDeliveryRemainingMinor: number;
  hasUnavailable: boolean;
};

export function Header({ site, categories, customer }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const { count, setCount, version, refresh, registerOpenCart } = useCart();
  const toast = useToast();
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartData | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (searchOpen) setTimeout(() => searchRef.current?.focus(), 40);
  }, [searchOpen]);

  const loadCart = useCallback(async () => {
    try {
      const res = await api<{ cart: CartData }>("/api/cart");
      setCart(res.cart);
      setCount(Number(res.cart.itemCount || 0));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not load your bag.", "error");
    } finally {
      setCartLoading(false);
    }
  }, [setCount, toast]);

  const openCart = useCallback(() => {
    setCartOpen(true);
    setCartLoading(true);
    loadCart();
  }, [loadCart]);

  useEffect(() => {
    registerOpenCart(openCart);
  }, [openCart, registerOpenCart]);

  useEffect(() => {
    if (cartOpen) loadCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCartOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [cartOpen]);

  async function updateLine(itemId: string, quantity: number) {
    setBusyLine(itemId);
    try {
      const res = await api<{ cart: CartData }>(`/api/cart/${itemId}`, { method: "PATCH", json: { quantity } });
      setCart(res.cart);
      setCount(Number(res.cart.itemCount || 0));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update your bag.", "error");
      loadCart();
    } finally {
      setBusyLine(null);
    }
  }

  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await api("/api/auth/logout", { method: "POST", json: {} });
      setCount(0);
      toast("You've been signed out.", "success");
      router.push("/");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not sign you out.", "error");
    } finally {
      setSigningOut(false);
    }
  }

  async function removeLine(itemId: string) {
    setBusyLine(itemId);
    try {
      const res = await api<{ cart: CartData }>(`/api/cart/${itemId}`, { method: "DELETE" });
      setCart(res.cart);
      setCount(Number(res.cart.itemCount || 0));
      toast("Removed from your bag.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not remove the item.", "error");
    } finally {
      setBusyLine(null);
    }
  }

  function submitSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") || "").trim();
    setSearchOpen(false);
    router.push(q ? `/shop?q=${encodeURIComponent(q)}` : "/shop");
  }

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  const nav = [
    { href: "/", label: "Home" },
    { href: "/shop", label: "Shop" },
    { href: "/about", label: "About" },
    { href: "/contact", label: "Contact" },
  ];

  return (
    <header className={`site-header ${scrolled ? "scrolled" : ""}`}>
      {site.announcement?.enabled && site.announcement.text ? (
        <div className="announce" role="region" aria-label="Announcement">
          {site.announcement.link ? <Link href={site.announcement.link}>{site.announcement.text}</Link> : site.announcement.text}
        </div>
      ) : null}
      <div className="container header-inner">
        <button type="button" className="icon-btn menu-btn" aria-label={mobileOpen ? "Close menu" : "Open menu"} aria-expanded={mobileOpen} onClick={() => setMobileOpen((v) => !v)}>
          {mobileOpen ? <IconClose /> : <IconMenu />}
        </button>
        <Link href="/" className="logo" aria-label={`${site.siteName} home`}>
          {site.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={site.logoUrl} alt={site.siteName} />
          ) : (
            <>
              {site.siteName || "ORVA"}
              <span>.</span>
            </>
          )}
        </Link>
        <nav className="nav-links" aria-label="Primary">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className={isActive(n.href) ? "active" : ""}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          <button type="button" className="icon-btn" aria-label="Search products" onClick={() => setSearchOpen((v) => !v)}>
            <IconSearch />
          </button>
          <Link href={customer ? "/account" : "/login"} className="icon-btn" aria-label={customer ? `Account — ${customer.firstName}` : "Sign in"}>
            <IconUser />
          </Link>
          {customer ? (
            <button type="button" className="btn-link small" onClick={() => signOut()} disabled={signingOut} style={{ color: "var(--cream)", opacity: 0.8, marginLeft: "4px" }}>
              {signingOut ? "…" : "Sign out"}
            </button>
          ) : null}
          <button type="button" className="icon-btn" aria-label={`Open bag, ${count} item${count === 1 ? "" : "s"}`} onClick={openCart}>
            <IconBag />
            {count > 0 ? <span className="icon-count">{count > 99 ? "99+" : count}</span> : null}
          </button>
        </div>
      </div>

      {searchOpen ? (
        <div className="search-bar">
          <div className="container">
            <form className="search-form" onSubmit={submitSearch} role="search">
              <IconSearch size={24} />
              <input ref={searchRef} name="q" placeholder="Search the collection…" aria-label="Search products" autoComplete="off" />
              <button type="button" className="search-close" aria-label="Close search" onClick={() => setSearchOpen(false)}>
                <IconClose size={22} />
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {mobileOpen ? (
        <div className="mobile-panel">
          <nav aria-label="Mobile">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className={isActive(n.href) ? "active" : ""}>
                {n.label}
              </Link>
            ))}
            <Link href={customer ? "/account" : "/login"}>{customer ? `My account (${customer.firstName})` : "Sign in / Register"}</Link>
            {customer && <button type="button" onClick={() => signOut()} disabled={signingOut} className="btn btn-outline btn-sm" style={{ marginTop: "8px" }}>{signingOut ? "Signing out…" : "Sign out"}</button>}
            <Link href="/track">Track my order</Link>
            <Link href="/support">Support</Link>
            <div className="mobile-cats">
              {categories.map((c) => (
                <Link key={c.id} href={`/shop?category=${c.slug}`}>
                  {c.name}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      ) : null}

      {cartOpen ? (
        <>
          <div className="overlay" onClick={() => setCartOpen(false)} aria-hidden="true" />
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Shopping bag">
            <div className="drawer-head">
              <h3>Your Bag {cart && cart.itemCount > 0 ? <span className="muted serif" style={{ fontSize: "1rem" }}>({cart.itemCount})</span> : null}</h3>
              <button type="button" className="drawer-close" aria-label="Close bag" onClick={() => setCartOpen(false)}>
                <IconClose size={22} />
              </button>
            </div>
            <div className="drawer-body">
              {cartLoading && !cart ? (
                <div className="loading-block">
                  <span className="spinner" /> Loading your bag…
                </div>
              ) : !cart || cart.items.length === 0 ? (
                <div className="empty-state" style={{ border: 0, background: "transparent" }}>
                  <h3>Your bag is empty</h3>
                  <p>Discover something you love in the collection.</p>
                  <Link href="/shop" className="btn btn-outline btn-sm" onClick={() => setCartOpen(false)}>
                    Start shopping <span className="arrow">→</span>
                  </Link>
                </div>
              ) : (
                cart.items.map((it) => (
                  <div className="cart-line" key={it.id}>
                    <Link href={`/product/${it.slug}`} onClick={() => setCartOpen(false)}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="cart-line-img" src={it.imageUrl || "/images/placeholder.svg"} alt={it.name} />
                    </Link>
                    <div>
                      <Link href={`/product/${it.slug}`} className="cart-line-name" onClick={() => setCartOpen(false)}>
                        {it.name}
                      </Link>
                      {it.variantLabel ? <div className="cart-line-variant">{it.variantLabel}</div> : null}
                      <div className="muted small">{it.vendorName || "ORVA"}</div>
                      {!it.available ? <div className="stock-note">{it.unavailableReason || "No longer available"}</div> : null}
                      <div className="flex items-center between gap-2" style={{ marginTop: 8 }}>
                        <div className="qty">
                          <button type="button" aria-label="Decrease quantity" disabled={busyLine === it.id || it.quantity <= 1} onClick={() => updateLine(it.id, it.quantity - 1)}>
                            <IconMinus size={13} />
                          </button>
                          <span>{it.quantity}</span>
                          <button type="button" aria-label="Increase quantity" disabled={busyLine === it.id || it.quantity >= Math.min(it.maxQty || 10, it.stockAvailable || 10)} onClick={() => updateLine(it.id, Math.min(it.quantity + 1, it.maxQty || 10, it.stockAvailable || 10))}>
                            <IconPlus size={13} />
                          </button>
                        </div>
                        <span className="strong nowrap">{formatMoney(it.lineTotalMinor)}</span>
                        <button type="button" className="btn-link muted" aria-label={`Remove ${it.name}`} disabled={busyLine === it.id} onClick={() => removeLine(it.id)} style={{ color: "var(--muted)" }}>
                          <IconTrash size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            {cart && cart.items.length > 0 ? (
              <div className="drawer-foot">
                {cart.freeDeliveryThresholdMinor > 0 && cart.freeDeliveryRemainingMinor > 0 && cart.items.some((i) => i.available && i.vendorId) ? (
                  <div className="notice" style={{ marginBottom: 12, padding: "8px 12px", fontSize: "0.8rem" }}>
                    Add {formatMoney(cart.freeDeliveryRemainingMinor)} more to unlock free delivery.
                  </div>
                ) : null}
                {cart.freeDeliveryThresholdMinor > 0 && cart.freeDeliveryRemainingMinor <= 0 && cart.items.some((i) => i.available && i.vendorId) ? (
                  <div className="notice success" style={{ marginBottom: 12, padding: "8px 12px", fontSize: "0.8rem" }}>
                    You&apos;ve unlocked free delivery.
                  </div>
                ) : null}
                {cart.savingsMinor > 0 ? (
                  <div className="summary-row discount">
                    <span>You save</span>
                    <span>−{formatMoney(cart.savingsMinor)}</span>
                  </div>
                ) : null}
                <div className="summary-row">
                  <span>Subtotal</span>
                  <span className="strong">{formatMoney(cart.subtotalMinor)}</span>
                </div>
                <div className="summary-row muted small">
                  <span>Delivery &amp; taxes</span>
                  <span>Calculated at checkout</span>
                </div>
                {cart.hasUnavailable ? (
                  <div className="notice danger" style={{ margin: "10px 0", padding: "8px 12px", fontSize: "0.8rem" }}>
                    Some items are unavailable. Remove or update them to continue.
                  </div>
                ) : null}
                <div className="mt-2" style={{ display: "grid", gap: 8 }}>
                  <Link href="/checkout" className={`btn btn-block ${cart.hasUnavailable ? "disabled" : ""}`} aria-disabled={cart.hasUnavailable} onClick={(e) => { if (cart.hasUnavailable) e.preventDefault(); else setCartOpen(false); }}>
                    Checkout · {formatMoney(cart.subtotalMinor)}
                  </Link>
                  <Link href="/cart" className="btn btn-outline btn-block" onClick={() => setCartOpen(false)}>
                    View full bag
                  </Link>
                </div>
              </div>
            ) : null}
          </aside>
        </>
      ) : null}
    </header>
  );
}

void ClientError;
