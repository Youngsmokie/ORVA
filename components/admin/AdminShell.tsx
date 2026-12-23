"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { ROLE_LABEL } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type NavItem = { href: string; label: string; exact?: boolean; roles?: string[] };

const GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Overview", items: [{ href: "/admin", label: "Dashboard", exact: true }] },
  {
    label: "Marketplace",
    items: [
      { href: "/admin/orders", label: "Orders" },
      { href: "/admin/products", label: "Products" },
      { href: "/admin/categories", label: "Categories", roles: ["super_admin", "admin"] },
      { href: "/admin/vendors", label: "Vendors" },
      { href: "/admin/customers", label: "Customers" },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/admin/payments", label: "Payments & splits" },
      { href: "/admin/settlements", label: "Vendor settlements" },
      { href: "/admin/refunds", label: "Refunds" },
      { href: "/admin/reports", label: "Reports" },
    ],
  },
  { label: "Delivery", items: [{ href: "/admin/riders", label: "Riders & deliveries" }] },
  { label: "Support", items: [{ href: "/admin/support", label: "Support inbox" }] },
  {
    label: "Configuration",
    items: [
      { href: "/admin/settings", label: "Settings", roles: ["super_admin", "admin"] },
      { href: "/admin/integrations/supabase", label: "Supabase Integration", roles: ["super_admin"] },
      { href: "/admin/team", label: "Team & roles", roles: ["super_admin"] },
      { href: "/admin/audit", label: "Audit log", roles: ["super_admin", "admin"] },
      { href: "/admin/account", label: "My account & 2FA" },
    ],
  },
];

function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function sectionLabel(pathname: string): string {
  const all = GROUPS.flatMap((g) => g.items);
  const hit = all.filter((i) => isActive(pathname, i)).sort((a, b) => b.href.length - a.href.length)[0];
  return hit?.label ?? "Admin";
}

export function AdminShell({
  admin,
  children,
}: {
  admin: { id: string; name: string; email: string; role: string; totpEnabled?: boolean };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api("/api/admin/auth", { method: "POST", json: { action: "logout" } });
      window.location.href = "/admin/login";
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not sign out.", "error");
      setBusy(false);
    }
  }

  const can = (item: NavItem) => !item.roles || item.roles.includes(admin.role);
  const initials = admin.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");

  return (
    <div className="portal">
      <aside className="portal-side" aria-label="Admin navigation" style={{ borderTop: "3px solid var(--gold)" }}>
        <div className="portal-side-top">
          <Link href="/admin" className="logo" style={{ color: "var(--cream)" }}>
            ORVA<span style={{ color: "var(--gold)" }}>.</span>
          </Link>
          <span className="portal-label">Admin console</span>
        </div>
        <div className="portal-identity">
          <span className="avatar">{initials || "AD"}</span>
          <div style={{ minWidth: 0 }}>
            <strong>{admin.name}</strong>
            <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ROLE_LABEL[admin.role] || admin.role}</span>
          </div>
        </div>
        <nav className="portal-nav">
          {GROUPS.map((g) => {
            const items = g.items.filter(can);
            if (items.length === 0) return null;
            return (
              <div key={g.label}>
                <div className="nav-group">{g.label}</div>
                {items.map((n) => {
                  const active = isActive(pathname, n);
                  return (
                    <Link key={n.href} href={n.href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                      {n.label}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>
        <div className="portal-side-foot">
          {!admin.totpEnabled ? (
            <Link href="/admin/account" className="notice warn small" style={{ display: "block", marginBottom: 8, padding: "8px 10px", textDecoration: "none" }}>
              <strong>2FA is off.</strong> Protect your admin account →
            </Link>
          ) : null}
          <Link href="/" className="btn btn-ghost btn-sm btn-block" style={{ color: "rgba(243,238,230,0.8)", marginBottom: 6 }} target="_blank">
            View storefront ↗
          </Link>
          <button type="button" className="btn-link small" style={{ color: "rgba(243,238,230,0.65)" }} onClick={logout} disabled={busy}>
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </div>
      </aside>
      <main className="portal-main">
        <div className="portal-top">
          <div className="crumbs">Admin / {sectionLabel(pathname)}</div>
          <div className="flex items-center gap-2">
            <span className={`badge badge-${admin.role === "super_admin" ? "gold" : admin.role === "admin" ? "navy" : "muted"}`}>{ROLE_LABEL[admin.role] || admin.role}</span>
            <Link href="/admin/account" className="small muted" style={{ textDecoration: "underline" }}>
              {admin.email}
            </Link>
          </div>
        </div>
        <div className="portal-content">{children}</div>
      </main>
    </div>
  );
}
