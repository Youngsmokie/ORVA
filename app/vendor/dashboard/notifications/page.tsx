"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime } from "@/lib/shared";

type N = { id: string; type: string; title: string; body: string; link: string | null; read: boolean; createdAt: string };

export default function VendorNotificationsPage() {
  const [items, setItems] = useState<N[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ notifications: N[] }>("/api/notifications?audience=vendor&limit=50");
      setItems(res.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function mark(id?: string) {
    try {
      await api("/api/notifications?audience=vendor", { method: "PATCH", json: id ? { id } : { all: true } });
      setItems((l) => l.map((n) => (id ? (n.id === id ? { ...n, read: true } : n) : { ...n, read: true })));
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not update notifications.");
    }
  }

  const unread = items.filter((n) => !n.read).length;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Updates</span>
          <h1 className="serif">Notifications.</h1>
          <p className="muted small">Order, listing approval, stock and account updates. {unread} unread.</p>
        </div>
        {unread > 0 ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => mark()}>
            Mark all as read
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading notifications…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <h3>No notifications yet</h3>
          <p>When you receive an order, a listing is approved or stock runs low, you&apos;ll see it here.</p>
        </div>
      ) : (
        <div className="stack">
          {items.map((n) => (
            <div key={n.id} className="panel card-pad" style={{ opacity: n.read ? 0.7 : 1, borderLeft: n.read ? undefined : "3px solid var(--gold)" }}>
              <div className="flex between items-start gap-2 wrap">
                <div>
                  <div className="flex items-center gap-2 wrap">
                    <strong>{n.title}</strong>
                    {!n.read ? <span className="badge badge-gold">New</span> : null}
                    <span className="badge badge-muted">{n.type.replace(/_/g, " ")}</span>
                  </div>
                  <p className="muted small" style={{ margin: "6px 0" }}>{n.body}</p>
                  <span className="muted tiny">{formatDateTime(n.createdAt)}</span>
                </div>
                <div className="flex gap-2 wrap">
                  {n.link ? (
                    <Link href={n.link.replace(/^\/vendor/, "/vendor/dashboard")} className="btn btn-outline btn-sm">
                      Open
                    </Link>
                  ) : null}
                  {!n.read ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => mark(n.id)}>
                      Mark read
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
