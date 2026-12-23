"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { useCart, useToast } from "@/components/Providers";

const NAV = [
  { href: "/account", label: "Overview", exact: true },
  { href: "/account/orders", label: "My orders" },
  { href: "/account/wishlist", label: "Wishlist" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/profile", label: "Profile & security" },
];

export function AccountSidebar({ name, email }: { name: string; email: string }) {
  const pathname = usePathname();
  const toast = useToast();
  const { setCount, bump } = useCart();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api("/api/auth/logout", { method: "POST", json: {} });
      setCount(0);
      bump();
      toast("You've been signed out.", "success");
      window.location.href = "/";
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not sign you out.", "error");
      setBusy(false);
    }
  }

  return (
    <aside className="portal-side" aria-label="Account navigation">
      <div className="portal-user">
        <span className="portal-avatar">{name.slice(0, 1).toUpperCase()}</span>
        <div>
          <strong style={{ display: "block" }}>{name}</strong>
          <span className="muted tiny">{email}</span>
        </div>
      </div>
      <nav className="portal-nav">
        {NAV.map((n) => {
          const active = n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(`${n.href}/`);
          return (
            <Link key={n.href} href={n.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
              {n.label}
            </Link>
          );
        })}
      </nav>
      <div className="portal-side-foot">
        <Link href="/support" className="btn btn-outline btn-sm btn-block">
          Help &amp; support
        </Link>
        <button type="button" className="btn-link small" onClick={logout} disabled={busy}>
          {busy ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </aside>
  );
}
