"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatMoney, formatDate } from "@/lib/shared";
import { useToast } from "@/components/Providers";

type Row = {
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
  ratingAvg: number;
  updatedAt: string;
  categoryName: string;
  categoryId: string;
  vendorId: string | null;
  vendorName: string | null;
  vendorStatus: string | null;
  imageUrl: string | null;
  variantCount: number;
};
type Payload = {
  products: Row[];
  categories: { id: string; name: string }[];
  vendors: { id: string; name: string; status: string }[];
  counts: { pending: number; outOfStock: number; lowStock: number; total: number };
};

const APPROVAL_TABS = [
  { k: "", label: "All" },
  { k: "pending", label: "Pending approval" },
  { k: "approved", label: "Approved" },
  { k: "rejected", label: "Rejected" },
];

export default function AdminProductsPage() {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [approval, setApproval] = useState("");
  const [status, setStatus] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [stock, setStock] = useState("");
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (search) sp.set("q", search);
      if (approval) sp.set("approval", approval);
      if (status) sp.set("status", status);
      if (vendorId) sp.set("vendorId", vendorId);
      if (categoryId) sp.set("categoryId", categoryId);
      if (stock) sp.set("stock", stock);
      setData(await api<Payload>(`/api/admin/products${sp.toString() ? `?${sp}` : ""}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load products.");
    } finally {
      setLoading(false);
    }
  }, [search, approval, status, vendorId, categoryId, stock]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = Boolean(search || approval || status || vendorId || categoryId || stock);

  async function flag(id: string, payload: Record<string, unknown>, okMessage?: string) {
    setBusy(id);
    try {
      const res = await api<{ message: string }>(`/api/admin/products/${id}/flags`, { method: "PATCH", json: payload });
      toast(okMessage || res.message, "success");
      setRejecting(null);
      setRejectReason("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update this product.", "error");
    } finally {
      setBusy(null);
    }
  }

  const items = data?.products || [];
  const counts = data?.counts;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Catalogue</span>
          <h1 className="serif">Products.</h1>
          <p className="muted small">Review vendor listings, manage the ORVA catalogue, feature products and fix stock. {counts ? `${counts.total} products · ${counts.pending} awaiting approval · ${counts.lowStock} low stock · ${counts.outOfStock} out of stock.` : ""}</p>
        </div>
        <Link href="/admin/products/new" className="btn btn-sm">
          + Add product
        </Link>
      </div>

      <div className="flex between items-center wrap gap-2 mb-2">
        <div className="chips" role="tablist" aria-label="Approval filter">
          {APPROVAL_TABS.map((t) => (
            <button key={t.k} type="button" role="tab" aria-selected={approval === t.k} className={`chip ${approval === t.k ? "active" : ""}`} onClick={() => setApproval(t.k)}>
              {t.label}
              {t.k === "pending" && counts ? <span style={{ opacity: 0.65 }}> {counts.pending}</span> : null}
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
          <input className="input" placeholder="Name, slug or SKU…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
          <button type="submit" className="btn btn-outline btn-sm">
            Search
          </button>
        </form>
      </div>

      <div className="panel card-pad mb-2">
        <div className="form-row-3">
          <div className="field" style={{ margin: 0 }}>
            <label className="label" htmlFor="ap-status">
              Visibility
            </label>
            <select id="ap-status" className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any visibility</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label className="label" htmlFor="ap-stock">
              Stock
            </label>
            <select id="ap-stock" className="select" value={stock} onChange={(e) => setStock(e.target.value)}>
              <option value="">Any stock level</option>
              <option value="low">Low stock ({counts?.lowStock ?? 0})</option>
              <option value="out">Out of stock ({counts?.outOfStock ?? 0})</option>
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label className="label" htmlFor="ap-vendor">
              Seller
            </label>
            <select id="ap-vendor" className="select" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              <option value="">All sellers</option>
              <option value="orva">ORVA own label</option>
              {(data?.vendors || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label className="label" htmlFor="ap-cat">
              Category
            </label>
            <select id="ap-cat" className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {(data?.categories || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        {filtered ? (
          <button
            type="button"
            className="btn-link small mt-2"
            onClick={() => {
              setQ("");
              setSearch("");
              setApproval("");
              setStatus("");
              setVendorId("");
              setCategoryId("");
              setStock("");
            }}
          >
            Clear all filters
          </button>
        ) : null}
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
          <h3>No products found</h3>
          <p>{filtered ? "No products match these filters." : "The catalogue is empty. Add the first product to get started."}</p>
          {filtered ? (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setQ(""); setSearch(""); setApproval(""); setStatus(""); setVendorId(""); setCategoryId(""); setStock(""); }}>
              Clear filters
            </button>
          ) : (
            <Link href="/admin/products/new" className="btn btn-sm">
              Add a product
            </Link>
          )}
        </div>
      ) : (
        <div className="table-wrap panel" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Seller</th>
                <th className="num">Price</th>
                <th className="num">Stock</th>
                <th>Approval</th>
                <th>Visibility</th>
                <th className="num">Sold</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover", flex: "0 0 44px" }} />
                      <div>
                        <Link href={`/admin/products/${p.id}`} style={{ fontWeight: 600, textDecoration: "underline" }}>
                          {p.name}
                        </Link>
                        <span className="muted tiny" style={{ display: "block" }}>
                          {p.categoryName}
                          {p.variantCount > 0 ? ` · ${p.variantCount} variants` : ""} {p.isFeatured ? " · ★ featured" : ""}
                        </span>
                        {p.rejectionReason ? (
                          <span className="tiny" style={{ display: "block", color: "var(--danger)" }}>
                            Rejected: {p.rejectionReason}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td>
                    {p.vendorId ? (
                      <>
                        <Link href={`/admin/vendors/${p.vendorId}`} style={{ textDecoration: "underline" }}>
                          {p.vendorName}
                        </Link>
                        {p.vendorStatus && p.vendorStatus !== "approved" ? <span className="badge badge-warn" style={{ display: "inline-block", marginTop: 3 }}>{p.vendorStatus.replace("_", " ")}</span> : null}
                      </>
                    ) : (
                      <span className="muted small">ORVA own label</span>
                    )}
                  </td>
                  <td className="num nowrap">
                    {formatMoney(p.priceMinor)}
                    {p.compareAtPriceMinor && p.compareAtPriceMinor > p.priceMinor ? (
                      <span className="muted tiny" style={{ display: "block", textDecoration: "line-through" }}>
                        {formatMoney(p.compareAtPriceMinor)}
                      </span>
                    ) : null}
                  </td>
                  <td className="num">
                    <span className={`badge badge-${p.stockQuantity === 0 ? "danger" : p.stockQuantity <= p.lowStockThreshold ? "warn" : "success"}`}>{p.stockQuantity}</span>
                  </td>
                  <td>
                    <span className={`badge badge-${p.approvalStatus === "approved" ? "success" : p.approvalStatus === "rejected" ? "danger" : "warn"}`}>
                      {p.approvalStatus === "approved" ? "Approved" : p.approvalStatus === "rejected" ? "Rejected" : "Pending"}
                    </span>
                  </td>
                  <td>
                    <span className={`badge badge-${p.status === "published" ? "navy" : p.status === "archived" ? "muted" : "muted"}`} style={{ textTransform: "capitalize" }}>
                      {p.status}
                    </span>
                    <span className="muted tiny" style={{ display: "block", marginTop: 3 }}>Updated {formatDate(p.updatedAt)}</span>
                  </td>
                  <td className="num">{p.soldCount}</td>
                  <td className="right nowrap">
                    <div className="flex gap-1" style={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
                      {p.approvalStatus === "pending" || p.approvalStatus === "rejected" ? (
                        <button type="button" className="btn btn-success btn-sm" onClick={() => flag(p.id, { approvalStatus: "approved", status: "published", rejectionReason: null })} disabled={busy === p.id}>
                          Approve
                        </button>
                      ) : null}
                      {p.approvalStatus !== "rejected" ? (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => { setRejecting(rejecting === p.id ? null : p.id); setRejectReason(""); }} disabled={busy === p.id}>
                          Reject
                        </button>
                      ) : null}
                      <Link href={`/admin/products/${p.id}`} className="btn btn-outline btn-sm">
                        Edit
                      </Link>
                    </div>
                    {rejecting === p.id ? (
                      <div className="flex gap-2 items-end wrap mt-2" style={{ justifyContent: "flex-end" }}>
                        <input
                          className="input"
                          style={{ maxWidth: 260, padding: "7px 10px", fontSize: "0.82rem" }}
                          placeholder="Reason shared with the vendor…"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          maxLength={300}
                          aria-label={`Rejection reason for ${p.name}`}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            if (rejectReason.trim().length < 3) return toast("Add a short reason so the vendor knows what to fix.", "info");
                            flag(p.id, { approvalStatus: "rejected", status: "draft", rejectionReason: rejectReason.trim() });
                          }}
                          disabled={busy === p.id}
                        >
                          Confirm reject
                        </button>
                      </div>
                    ) : null}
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
