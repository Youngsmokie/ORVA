"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate, badgeTone } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type P = {
  id: string;
  name: string;
  slug: string;
  priceMinor: number;
  compareAtPriceMinor: number | null;
  stockQuantity: number;
  lowStockThreshold: number;
  status: string;
  approvalStatus: string;
  rejectionReason: string | null;
  isFeatured: boolean;
  soldCount: number;
  updatedAt: string;
  categoryName: string;
  imageUrl: string | null;
  variantCount: number;
};

const APPROVAL_LABEL: Record<string, string> = { approved: "Approved", pending: "Pending review", rejected: "Rejected" };
const FILTERS = [
  { k: "all", label: "All" },
  { k: "live", label: "Live" },
  { k: "pending", label: "Pending review" },
  { k: "rejected", label: "Rejected" },
  { k: "draft", label: "Drafts / archived" },
];

export default function VendorProductsPage() {
  const toast = useToast();
  const [items, setItems] = useState<P[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [stockEdits, setStockEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ products: P[] }>("/api/vendor/products");
      setItems(res.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your products.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length, live: 0, pending: 0, rejected: 0, draft: 0 };
    for (const p of items) {
      if (p.status === "published" && p.approvalStatus === "approved") c.live++;
      else if (p.status === "published" && p.approvalStatus === "pending") c.pending++;
      else if (p.approvalStatus === "rejected") c.rejected++;
      else c.draft++;
    }
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((p) => {
      if (needle && !p.name.toLowerCase().includes(needle)) return false;
      if (filter === "live") return p.status === "published" && p.approvalStatus === "approved";
      if (filter === "pending") return p.status === "published" && p.approvalStatus === "pending";
      if (filter === "rejected") return p.approvalStatus === "rejected";
      if (filter === "draft") return !(p.status === "published" && p.approvalStatus === "approved") && !(p.status === "published" && p.approvalStatus === "pending") && p.approvalStatus !== "rejected";
      return true;
    });
  }, [items, q, filter]);

  async function saveStock(p: P) {
    const raw = stockEdits[p.id];
    if (raw === undefined || raw === "") return;
    setBusy(p.id);
    try {
      const res = await api<{ product: { stockQuantity: number }; message: string }>(`/api/vendor/products/${p.id}/stock`, { method: "PATCH", json: { mode: "set", quantity: Number(raw) } });
      setItems((list) => list.map((x) => (x.id === p.id ? { ...x, stockQuantity: res.product.stockQuantity } : x)));
      setStockEdits((s) => {
        const next = { ...s };
        delete next[p.id];
        return next;
      });
      toast(`${p.name}: stock set to ${res.product.stockQuantity}.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update stock.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove(p: P) {
    if (!window.confirm(`Delete or archive “${p.name}”? Products that appear in past orders are archived instead of deleted.`)) return;
    setBusy(p.id);
    try {
      const res = await api<{ message: string }>(`/api/vendor/products/${p.id}`, { method: "DELETE" });
      toast(res.message, "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete this product.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Catalogue</span>
          <h1 className="serif">Products.</h1>
          <p className="muted small">Add and manage your listings. New or edited listings are reviewed by ORVA before going live.</p>
        </div>
        <Link href="/vendor/dashboard/products/new" className="btn btn-sm">
          + Add product
        </Link>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Filter products">
          {FILTERS.map((f) => (
            <button key={f.k} type="button" role="tab" aria-selected={filter === f.k} className={`chip ${filter === f.k ? "active" : ""}`} onClick={() => setFilter(f.k)}>
              {f.label} <span style={{ opacity: 0.6 }}>{counts[f.k]}</span>
            </button>
          ))}
        </div>
        <div className="input-group" style={{ maxWidth: 300 }}>
          <input className="input" placeholder="Search your products…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your products" />
        </div>
      </div>

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading products…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <h3>No products yet</h3>
          <p>Add your first listing — it will be submitted for ORVA review and go live once approved.</p>
          <Link href="/vendor/dashboard/products/new" className="btn btn-sm">
            Add your first product <span className="arrow">→</span>
          </Link>
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-state">
          <h3>Nothing matches</h3>
          <p>Try a different filter or search term.</p>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setFilter("all"); setQ(""); }}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Status</th>
                <th>Quick stock</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const live = p.status === "published" && p.approvalStatus === "approved";
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", flex: "0 0 44px" }} />
                        <div>
                          <strong>{p.name}</strong>
                          <span className="muted tiny" style={{ display: "block" }}>
                            {p.categoryName}
                            {p.variantCount > 0 ? ` · ${p.variantCount} variant${p.variantCount === 1 ? "" : "s"}` : ""} · {p.soldCount} sold
                          </span>
                          {p.rejectionReason ? <span className="tiny" style={{ color: "var(--danger)", display: "block" }}>Reason: {p.rejectionReason}</span> : null}
                        </div>
                      </div>
                    </td>
                    <td className="nowrap">
                      {formatMoney(p.priceMinor)}
                      {p.compareAtPriceMinor && p.compareAtPriceMinor > p.priceMinor ? (
                        <span className="muted tiny" style={{ display: "block", textDecoration: "line-through" }}>
                          {formatMoney(p.compareAtPriceMinor)}
                        </span>
                      ) : null}
                    </td>
                    <td className="nowrap">
                      <span className={`badge badge-${p.stockQuantity === 0 ? "danger" : p.stockQuantity <= p.lowStockThreshold ? "warn" : "success"}`}>{p.stockQuantity} in stock</span>
                      {p.variantCount > 0 ? <span className="muted tiny" style={{ display: "block" }}>across variants</span> : null}
                    </td>
                    <td className="nowrap">
                      <span className={`badge badge-${p.status === "published" && p.approvalStatus === "approved" ? "success" : p.status === "draft" || p.status === "archived" ? "muted" : badgeTone(p.approvalStatus)}`}>
                        {p.status === "published" && p.approvalStatus === "approved" ? "Live" : p.status === "published" ? APPROVAL_LABEL[p.approvalStatus] || p.approvalStatus : p.status === "draft" ? "Draft" : "Archived"}
                      </span>
                      <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>Updated {formatDate(p.updatedAt)}</span>
                    </td>
                    <td>
                      <div className="input-group" style={{ maxWidth: 150 }}>
                        <input
                          className="input"
                          style={{ padding: "7px 9px", minWidth: 64 }}
                          inputMode="numeric"
                          placeholder={String(p.stockQuantity)}
                          value={stockEdits[p.id] ?? ""}
                          onChange={(e) => setStockEdits((s) => ({ ...s, [p.id]: e.target.value.replace(/[^\d]/g, "") }))}
                          aria-label={`New stock for ${p.name}`}
                          disabled={p.variantCount > 0}
                          title={p.variantCount > 0 ? "Stock is managed per variant in the editor" : "Set a new stock quantity"}
                        />
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => saveStock(p)} disabled={busy === p.id || p.variantCount > 0 || !stockEdits[p.id]}>
                          Set
                        </button>
                      </div>
                    </td>
                    <td className="right nowrap">
                      <span className="flex gap-1" style={{ justifyContent: "flex-end" }}>
                        {live ? (
                          <Link href={`/product/${p.slug}`} className="btn btn-ghost btn-sm" target="_blank">
                            View
                          </Link>
                        ) : null}
                        <Link href={`/vendor/dashboard/products/${p.id}`} className="btn btn-outline btn-sm">
                          Edit
                        </Link>
                        <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={() => remove(p)} disabled={busy === p.id} aria-label={`Delete ${p.name}`}>
                          Delete
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
