"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate } from "@/lib/shared";

type Row = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  isGuest: boolean;
  emailVerified: boolean;
  createdAt: string;
  orderCount: number;
  paidOrderCount: number;
  lifetimeMinor: number;
  lastOrderAt: string | null;
};
type Payload = { customers: Row[]; counts: { total: number; registered: number; suspended: number } };

const TABS = [
  { k: "", label: "All" },
  { k: "registered", label: "Registered" },
  { k: "guest", label: "Guest checkout" },
];
const STATUS = [
  { k: "", label: "Any status" },
  { k: "active", label: "Active" },
  { k: "suspended", label: "Suspended" },
];

export default function AdminCustomersPage() {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (search) sp.set("q", search);
      if (type) sp.set("type", type);
      if (status) sp.set("status", status);
      setData(await api<Payload>(`/api/admin/customers${sp.toString() ? `?${sp}` : ""}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load customers.");
    } finally {
      setLoading(false);
    }
  }, [search, type, status]);

  useEffect(() => {
    load();
  }, [load]);

  const customers = data?.customers || [];
  const counts = data?.counts;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">People</span>
          <h1 className="serif">Customers.</h1>
          <p className="muted small">
            Registered shoppers and guest buyers with real order and spend totals.
            {counts ? ` ${counts.total} total · ${counts.registered} registered · ${counts.suspended} suspended.` : ""}
          </p>
        </div>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Customer type">
          {TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={type === t.k} className={`chip ${type === t.k ? "active" : ""}`} onClick={() => setType(t.k)}>
              {t.label}
            </button>
          ))}
          <span style={{ width: 8 }} />
          {STATUS.map((s) => (
            <button key={s.k} type="button" aria-pressed={status === s.k} className={`chip ${status === s.k ? "active" : ""}`} onClick={() => setStatus(s.k)}>
              {s.label}
            </button>
          ))}
        </div>
        <form
          className="input-group"
          style={{ maxWidth: 320 }}
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <input className="input" placeholder="Name, email or phone…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading customers…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : customers.length === 0 ? (
        <div className="empty-state">
          <h3>No customers found</h3>
          <p>{search || type || status ? "No customers match these filters." : "Customers appear here after their first checkout or when they create an account."}</p>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Type</th>
                <th>Status</th>
                <th className="num">Orders</th>
                <th className="num">Paid orders</th>
                <th className="num">Lifetime spend</th>
                <th>Joined</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/admin/customers/${c.id}`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                      {c.name || "Guest customer"}
                    </Link>
                    <span className="muted tiny" style={{ display: "block" }}>{c.email}</span>
                    {c.phone ? <span className="muted tiny" style={{ display: "block" }}>{c.phone}</span> : null}
                  </td>
                  <td>
                    <span className={`badge badge-${c.isGuest ? "muted" : "navy"}`}>{c.isGuest ? "Guest" : "Registered"}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${c.status === "active" ? "success" : "danger"}`}>{c.status}</span>
                  </td>
                  <td className="num">{c.orderCount}</td>
                  <td className="num">{c.paidOrderCount}</td>
                  <td className="num">{formatMoney(c.lifetimeMinor)}</td>
                  <td className="small muted">
                    {formatDate(c.createdAt)}
                    {c.lastOrderAt ? <span style={{ display: "block" }}>Last order {formatDate(c.lastOrderAt)}</span> : null}
                  </td>
                  <td className="right">
                    <Link href={`/admin/customers/${c.id}`} className="btn btn-outline btn-sm">
                      Open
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
