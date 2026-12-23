"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime, timeAgo } from "@/lib/shared";

type Entry = {
  id: string;
  actorType: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: any;
  ip: string | null;
  createdAt: string;
};
type Payload = { entries: Entry[]; total: number; page: number; perPage: number; namespaces: string[] };

const ACTOR_TYPES = [
  { k: "", label: "Any actor" },
  { k: "admin", label: "Admins" },
  { k: "vendor", label: "Vendors" },
  { k: "customer", label: "Customers" },
  { k: "system", label: "System" },
];

export default function AdminAuditPage() {
  const [actorType, setActorType] = useState("");
  const [ns, setNs] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (actorType) sp.set("actorType", actorType);
      if (ns) sp.set("action", ns);
      if (search) sp.set("q", search);
      if (page > 1) sp.set("page", String(page));
      setData(await api<Payload>(`/api/admin/audit${sp.toString() ? `?${sp}` : ""}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the audit log.");
    } finally {
      setLoading(false);
    }
  }, [actorType, ns, search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.perPage)) : 1;
  const from = data && data.total > 0 ? (data.page - 1) * data.perPage + 1 : 0;
  const to = data ? Math.min(data.page * data.perPage, data.total) : 0;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Accountability</span>
          <h1 className="serif">Audit log.</h1>
          <p className="muted small">
            Append-only record of sensitive actions taken by admins, vendors, customers and system jobs — sign-ins, role changes, approvals, refunds, settings and integration updates.
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="flex gap-2 wrap items-center">
          <select
            className="select"
            style={{ maxWidth: 170, padding: "7px 12px", fontSize: "0.84rem" }}
            value={actorType}
            onChange={(e) => {
              setActorType(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by actor type"
          >
            {ACTOR_TYPES.map((a) => (
              <option key={a.k} value={a.k}>
                {a.label}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ maxWidth: 200, padding: "7px 12px", fontSize: "0.84rem" }}
            value={ns}
            onChange={(e) => {
              setNs(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by action category"
          >
            <option value="">All action categories</option>
            {(data?.namespaces || []).map((n) => (
              <option key={n} value={n}>
                {n}.*
              </option>
            ))}
          </select>
        </div>
        <form
          className="input-group"
          style={{ maxWidth: 340 }}
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(q.trim());
          }}
        >
          <input className="input" placeholder="Email, action, entity id or metadata…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search audit log" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>

      {(actorType || ns || search) && (
        <div className="mb-2">
          <button
            type="button"
            className="btn-link small"
            onClick={() => {
              setActorType("");
              setNs("");
              setQ("");
              setSearch("");
              setPage(1);
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="loading-block">
          <span className="spinner" /> Loading audit log…
        </div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : !data || data.entries.length === 0 ? (
        <div className="empty-state">
          <h3>No audit entries found</h3>
          <p>{actorType || ns || search ? "Try clearing or changing the filters." : "Actions will appear here as staff and users work in the marketplace."}</p>
        </div>
      ) : (
        <>
          <div className="table-wrap panel" style={{ padding: 0 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>IP</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.entries.map((e) => {
                  const isOpen = open === e.id;
                  const hasMeta = e.metadata && (typeof e.metadata !== "object" || Object.keys(e.metadata).length > 0);
                  return (
                    <EntryRow key={e.id}>
                      <tr>
                        <td className="small nowrap">
                          {timeAgo(e.createdAt)}
                          <span className="muted tiny" style={{ display: "block" }}>
                            {formatDateTime(e.createdAt)}
                          </span>
                        </td>
                        <td className="small">
                          <span className={`badge badge-${e.actorType === "admin" ? "navy" : e.actorType === "system" ? "muted" : "info"}`}>{e.actorType}</span>
                          <span className="tiny" style={{ display: "block", marginTop: 3, wordBreak: "break-all" }}>
                            {e.actorEmail || e.actorId || "—"}
                          </span>
                        </td>
                        <td className="small">
                          <strong style={{ wordBreak: "break-word" }}>{e.action}</strong>
                        </td>
                        <td className="small">
                          {e.entityType || "—"}
                          {e.entityId ? (
                            <span className="muted tiny" style={{ display: "block", wordBreak: "break-all" }}>
                              {e.entityId}
                            </span>
                          ) : null}
                        </td>
                        <td className="small muted">{e.ip || "—"}</td>
                        <td className="right">
                          {hasMeta ? (
                            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setOpen(isOpen ? null : e.id)} aria-expanded={isOpen}>
                              {isOpen ? "Hide" : "Metadata"}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                      {isOpen && hasMeta ? (
                        <tr>
                          <td colSpan={6} style={{ background: "var(--cream-2)" }}>
                            <pre className="code-block" style={{ margin: 0, maxHeight: 260, overflow: "auto" }}>
                              {JSON.stringify(e.metadata, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      ) : null}
                    </EntryRow>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex between items-center wrap gap-2 mt-2">
            <span className="muted small">
              Showing {from}–{to} of {data.total} entries{totalPages > 1 ? ` · page ${data.page} of ${totalPages}` : ""}
            </span>
            <div className="flex gap-2">
              <button type="button" className="btn btn-outline btn-sm" disabled={data.page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                ← Newer
              </button>
              <button type="button" className="btn btn-outline btn-sm" disabled={data.page >= totalPages || loading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Older →
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function EntryRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
