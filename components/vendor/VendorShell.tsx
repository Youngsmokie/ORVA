"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";

const NAV = [
  { href: "/vendor/dashboard", label: "Overview", exact: true },
  { href: "/vendor/dashboard/products", label: "Products" },
  { href: "/vendor/dashboard/products/new", label: "Add product", exact: true },
  { href: "/vendor/dashboard/orders", label: "Orders" },
  { href: "/vendor/dashboard/reviews", label: "Reviews" },
  { href: "/vendor/dashboard/earnings", label: "Earnings & payouts" },
  { href: "/vendor/dashboard/settlements", label: "Settlements" },
  { href: "/vendor/dashboard/store", label: "Store & profile" },
  { href: "/vendor/dashboard/notifications", label: "Notifications" },
];

function sectionLabel(pathname: string): string {
  if (pathname === "/vendor/dashboard") return "Overview";
  if (pathname.startsWith("/vendor/dashboard/products/new")) return "Add product";
  if (pathname.startsWith("/vendor/dashboard/products")) return "Products";
  if (pathname.startsWith("/vendor/dashboard/orders")) return "Orders";
  if (pathname.startsWith("/vendor/dashboard/reviews")) return "Reviews";
  if (pathname.startsWith("/vendor/dashboard/earnings")) return "Earnings & payouts";
  if (pathname.startsWith("/vendor/dashboard/settlements")) return "Settlements";
  if (pathname.startsWith("/vendor/dashboard/store")) return "Store & profile";
  if (pathname.startsWith("/vendor/dashboard/notifications")) return "Notifications";
  return "Vendor portal";
}

export function VendorShell({
  vendor,
  children,
}: {
  vendor: { businessName: string; email: string; status: string; slug: string; logoUrl?: string | null };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api("/api/vendor", { method: "POST", json: { action: "logout" } });
      window.location.href = "/vendor/login";
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not sign out.", "error");
      setBusy(false);
    }
  }

  return (
    <div className="portal">
      <aside className="portal-side" aria-label="Vendor navigation">
        <div className="portal-side-top">
          <Link href="/vendor/dashboard" className="logo" style={{ color: "var(--cream)" }}>
            ORVA<span style={{ color: "var(--gold)" }}>.</span>
          </Link>
          <span className="portal-label">Vendor dashboard</span>
        </div>
        <div className="portal-identity">
          <span className="avatar">{vendor.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={vendor.logoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
          ) : (
            vendor.businessName.slice(0, 1).toUpperCase()
          )}</span>
          <div style={{ minWidth: 0 }}>
            <strong>{vendor.businessName}</strong>
            <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{vendor.email}</span>
          </div>
        </div>
        <nav className="portal-nav">
          {vendor.status !== "approved" ? (
            <div className="notice warn small" style={{ margin: "0 4px 10px", padding: "8px 10px", background: "rgba(194,163,107,0.14)", borderColor: "rgba(194,163,107,0.35)", color: "var(--gold-soft)" }}>
              Status: <strong style={{ textTransform: "capitalize" }}>{vendor.status.replace("_", " ")}</strong>. Selling tools unlock after approval.
            </div>
          ) : null}
          <div className="nav-group">Store</div>
          {NAV.slice(0, 2).map((n) => {
            const active = n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(`${n.href}/`);
            return (
              <Link key={n.href} href={n.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                {n.label}
              </Link>
            );
          })}
          {vendor.status === "approved" ? (
            <Link href="/vendor/dashboard/products/new" className={pathname === "/vendor/dashboard/products/new" ? "active" : ""} aria-current={pathname === "/vendor/dashboard/products/new" ? "page" : undefined}>
              Add product
            </Link>
          ) : null}
          <div className="nav-group">Sell</div>
          {NAV.slice(3).map((n) => {
            const active = pathname === n.href || pathname.startsWith(`${n.href}/`);
            return (
              <Link key={n.href} href={n.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="portal-side-foot">
          {vendor.status === "approved" ? (
            <Link href={`/vendors/${vendor.slug}`} className="btn btn-outline-light btn-sm btn-block" target="_blank" style={{ marginBottom: 8 }}>
              View public store ↗
            </Link>
          ) : null}
          <Link href="/" className="btn btn-ghost btn-sm btn-block" style={{ color: "rgba(243,238,230,0.8)", marginBottom: 6 }}>
            ← Back to ORVA shop
          </Link>
          <button type="button" className="btn-link small" style={{ color: "rgba(243,238,230,0.65)" }} onClick={logout} disabled={busy}>
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </aside>
      <main className="portal-main">
        <div className="portal-top">
          <div>
            <div className="crumbs">Vendor / {sectionLabel(pathname)}</div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/vendor/dashboard/store" className="small muted" style={{ textDecoration: "underline" }}>
              {vendor.businessName}
            </Link>
          </div>
        </div>
        <div className="portal-content">{children}</div>
      </main>
    </div>
  );
}

export function VendorPageHead({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-title-row">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1 className="serif">{title}</h1>
        {subtitle ? <p className="muted small">{subtitle}</p> : null}
      </div>
      {children ? <div className="flex gap-2 wrap">{children}</div> : null}
    </div>
  );
}
