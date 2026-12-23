"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";

type Cat = { id: string; name: string; slug: string; description: string; imageUrl: string; sortOrder: number; isActive: boolean; productCount: number };
type Draft = { name: string; slug: string; description: string; imageUrl: string; sortOrder: string; isActive: boolean };
const EMPTY: Draft = { name: "", slug: "", description: "", imageUrl: "", sortOrder: "0", isActive: true };

export default function AdminCategoriesPage() {
  const toast = useToast();
  const [cats, setCats] = useState<Cat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Draft>(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ categories: Cat[] }>("/api/admin/categories");
      setCats(res.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load categories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(c: Cat) {
    setEditId(c.id);
    setForm({ name: c.name, slug: c.slug, description: c.description, imageUrl: c.imageUrl, sortOrder: String(c.sortOrder), isActive: c.isActive });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function reset() {
    setEditId(null);
    setForm(EMPTY);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) return toast("Enter a category name (at least 2 characters).", "info");
    setBusy(true);
    try {
      const payload = { name: form.name.trim(), slug: form.slug.trim() || undefined, description: form.description.trim(), imageUrl: form.imageUrl.trim(), sortOrder: Number(form.sortOrder) || 0, isActive: form.isActive };
      const res = editId
        ? await api<{ message: string }>(`/api/admin/categories/${editId}`, { method: "PATCH", json: payload })
        : await api<{ message: string }>("/api/admin/categories", { method: "POST", json: payload });
      toast(res.message, "success");
      reset();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not save the category.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(c: Cat) {
    setBusy(true);
    try {
      const res = await api<{ message: string }>(`/api/admin/categories/${c.id}`, { method: "PATCH", json: { isActive: !c.isActive } });
      toast(res.message, "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the category.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove(c: Cat) {
    if (!window.confirm(`Delete the category “${c.name}”? This only works when the category has no products.`)) return;
    setBusy(true);
    try {
      const res = await api<{ message: string }>(`/api/admin/categories/${c.id}`, { method: "DELETE" });
      toast(res.message, "success");
      if (editId === c.id) reset();
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete the category.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Catalogue</span>
          <h1 className="serif">Categories.</h1>
          <p className="muted small">The category tiles on the homepage and shop navigation. Inactive or empty categories are hidden from shoppers.</p>
        </div>
        <Link href="/admin/products" className="btn btn-outline btn-sm">
          View products
        </Link>
      </div>

      <div className="checkout-grid">
        <div>
          {loading ? (
            <div className="loading-block"><span className="spinner" /> Loading categories…</div>
          ) : error ? (
            <div className="error-block">
              {error}{" "}
              <button type="button" className="btn-link" onClick={load}>
                Retry
              </button>
            </div>
          ) : cats.length === 0 ? (
            <div className="empty-state">
              <h3>No categories yet</h3>
              <p>Create your first category using the form.</p>
            </div>
          ) : (
            <div className="table-wrap panel" style={{ padding: 0 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Slug</th>
                    <th className="num">Products</th>
                    <th className="num">Sort</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {cats.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={c.imageUrl || "/images/placeholder.svg"} alt="" style={{ width: 42, height: 42, borderRadius: 8, objectFit: "cover", flex: "0 0 42px" }} />
                          <div>
                            <strong>{c.name}</strong>
                            {c.description ? <span className="muted tiny" style={{ display: "block" }}>{c.description}</span> : null}
                          </div>
                        </div>
                      </td>
                      <td className="tiny muted">{c.slug}</td>
                      <td className="num">
                        <Link href={`/admin/products?categoryId=${c.id}`} style={{ textDecoration: "underline" }}>
                          {c.productCount}
                        </Link>
                      </td>
                      <td className="num">{c.sortOrder}</td>
                      <td>
                        <span className={`badge badge-${c.isActive ? "success" : "muted"}`}>{c.isActive ? "Active" : "Inactive"}</span>
                      </td>
                      <td className="right nowrap">
                        <div className="flex gap-1" style={{ justifyContent: "flex-end" }}>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => startEdit(c)} disabled={busy}>
                            Edit
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggle(c)} disabled={busy}>
                            {c.isActive ? "Deactivate" : "Activate"}
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={() => remove(c)} disabled={busy || c.productCount > 0} title={c.productCount > 0 ? "Move or delete its products first" : undefined}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside>
          <form onSubmit={save} className="card summary-card" noValidate>
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              {editId ? "Edit category" : "New category"}
            </h2>
            <div className="field">
              <label className="label" htmlFor="cat-name">
                Name *
              </label>
              <input id="cat-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} required placeholder="e.g. Home & Living" />
            </div>
            <div className="field">
              <label className="label" htmlFor="cat-slug">
                URL slug (optional)
              </label>
              <input id="cat-slug" className="input" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} maxLength={80} placeholder="auto-generated from name" />
            </div>
            <div className="field">
              <label className="label" htmlFor="cat-desc">
                Description
              </label>
              <textarea id="cat-desc" className="input" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={500} />
            </div>
            <div className="field">
              <label className="label" htmlFor="cat-img">
                Tile image (uploaded path or https:// URL)
              </label>
              <input id="cat-img" className="input" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} maxLength={500} placeholder="/images/cat-home.svg" />
              <span className="hint">Shown on the &ldquo;Shop by Category&rdquo; tiles. Empty falls back to the first product image.</span>
            </div>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="cat-sort">
                  Sort order
                </label>
                <input id="cat-sort" className="input" inputMode="numeric" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value.replace(/[^\d-]/g, "") })} />
              </div>
              <div className="field" style={{ justifyContent: "flex-end" }}>
                <label className="check" style={{ marginTop: 26 }}>
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                  <span>Active (visible in shop)</span>
                </label>
              </div>
            </div>
            <button type="submit" className="btn btn-block" disabled={busy}>
              {busy ? "Saving…" : editId ? "Save category" : "Create category"}
            </button>
            {editId ? (
              <button type="button" className="btn btn-ghost btn-sm btn-block mt-2" onClick={reset} disabled={busy}>
                Cancel edit
              </button>
            ) : null}
          </form>
        </aside>
      </div>
    </>
  );
}
