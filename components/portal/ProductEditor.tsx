"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, uploadFile } from "@/lib/client";
import { formatMoney } from "@/lib/shared";
import { useToast } from "@/components/Providers";
import { IconTrash } from "@/components/Icons";

type Cat = { id: string; name: string; slug?: string };
type VendorOpt = { id: string; name: string };
type Image = { id?: string; url: string; alt: string; storagePath: string | null };
type Variant = { id?: string; option1Name: string; option1Value: string; option2Name: string; option2Value: string; price: string; stockQuantity: string; sku: string };

type Props = {
  mode: "vendor" | "admin";
  productId?: string;
  categories: Cat[];
  vendors?: VendorOpt[];
  cancelHref: string;
  listHref: string;
  readOnly?: boolean;
};

const blank = {
  name: "",
  slug: "",
  categoryId: "",
  vendorId: "",
  description: "",
  shortDescription: "",
  price: "",
  compareAtPrice: "",
  sku: "",
  stockQuantity: "0",
  lowStockThreshold: "5",
  status: "published",
  isFeatured: false,
  approvalStatus: "pending",
  deliveryInfo: "",
  brand: "",
};

type SpecRow = { label: string; value: string };

export function ProductEditor({ mode, productId, categories, vendors = [], cancelHref, listHref, readOnly = false }: Props) {
  const router = useRouter();
  const toast = useToast();
  const isAdmin = mode === "admin";
  const base = isAdmin ? "/api/admin/products" : "/api/vendor/products";
  const [f, setF] = useState({ ...blank, categoryId: categories[0]?.id || "", approvalStatus: mode === "admin" ? "approved" : "pending" });
  const [images, setImages] = useState<Image[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [specs, setSpecs] = useState<SpecRow[]>([]);
  const [loading, setLoading] = useState(Boolean(productId));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [origStatus, setOrigStatus] = useState<string>("");
  const [slugTouched, setSlugTouched] = useState(false);

  const load = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api<{ product: any }>(`${base}/${productId}`);
      const p = res.product;
      setF({
        name: p.name || "",
        slug: p.slug || "",
        categoryId: p.categoryId || categories[0]?.id || "",
        vendorId: p.vendorId || "",
        description: p.description || "",
        shortDescription: p.shortDescription || "",
        price: p.price !== null && p.price !== undefined ? String(p.price) : "",
        compareAtPrice: p.compareAtPrice !== null && p.compareAtPrice !== undefined ? String(p.compareAtPrice) : "",
        sku: p.sku || "",
        stockQuantity: String(p.stockQuantity ?? 0),
        lowStockThreshold: String(p.lowStockThreshold ?? 5),
        status: p.status || "published",
        isFeatured: Boolean(p.isFeatured),
        approvalStatus: p.approvalStatus || "pending",
        deliveryInfo: p.deliveryInfo || "",
        brand: p.brand || "",
      });
      setSpecs(((p.specifications || []) as { label?: string; value?: string }[]).map((s) => ({ label: String(s.label || ""), value: String(s.value || "") })));
      setOrigStatus(p.approvalStatus || "");
      setRejectReason(p.rejectionReason || "");
      setImages((p.images || []).map((im: any) => ({ id: im.id, url: im.url, alt: im.alt || "", storagePath: im.storagePath || null })));
      setVariants(
        (p.variants || []).map((v: any) => ({
          id: v.id,
          option1Name: v.option1Name || "Size",
          option1Value: v.option1Value || "",
          option2Name: v.option2Name || "",
          option2Value: v.option2Value || "",
          price: v.price !== null && v.price !== undefined ? String(v.price) : "",
          stockQuantity: String(v.stockQuantity ?? 0),
          sku: v.sku || "",
        })),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load this product.");
    } finally {
      setLoading(false);
    }
  }, [base, categories, productId]);

  useEffect(() => {
    load();
  }, [load]);

  function set<K extends keyof typeof f>(k: K, v: (typeof f)[K]) {
    setF((x) => ({ ...x, [k]: v }));
  }

  async function onUpload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(files).slice(0, 6)) {
        const up = await uploadFile(file, "products", "image");
        setImages((list) => [...list, { url: up.url, alt: f.name || "", storagePath: up.storagePath }]);
      }
      toast("Image uploaded.", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload that image.");
    } finally {
      setUploading(false);
    }
  }

  function moveImage(i: number, dir: -1 | 1) {
    setImages((list) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function addVariant() {
    setVariants((v) => [
      ...v,
      { option1Name: v[0]?.option1Name || "Size", option1Value: "", option2Name: v[0]?.option2Name || "", option2Value: "", price: "", stockQuantity: "0", sku: "" },
    ]);
  }

  function setVariant(i: number, patch: Partial<Variant>) {
    setVariants((list) => list.map((v, idx) => (idx === i ? { ...v, ...patch } : v)));
  }

  async function save(e: React.FormEvent, override?: { status?: string; approvalStatus?: string; rejectionReason?: string; isFeatured?: boolean }) {
    e?.preventDefault();
    setError(null);
    if (f.name.trim().length < 3) return setError("Please enter a product name (at least 3 characters).");
    if (!f.categoryId) return setError("Please choose a category.");
    const priceNum = Number(f.price);
    if (!Number.isFinite(priceNum) || priceNum <= 0) return setError("Enter a selling price greater than zero.");
    if (priceNum > 500000) return setError("That price looks too high. Please check the amount in GH₵.");
    setBusy(true);
    const payload: any = {
      name: f.name,
      slug: f.slug || undefined,
      categoryId: f.categoryId,
      description: f.description,
      shortDescription: f.shortDescription,
      price: priceNum,
      compareAtPrice: f.compareAtPrice === "" ? null : Number(f.compareAtPrice),
      sku: f.sku || null,
      stockQuantity: Number(f.stockQuantity) || 0,
      lowStockThreshold: Number(f.lowStockThreshold) || 5,
      deliveryInfo: f.deliveryInfo,
      brand: f.brand.trim() || null,
      specifications: specs.map((s) => ({ label: s.label.trim(), value: s.value.trim() })).filter((s) => s.label && s.value),
      status: override?.status ?? f.status,
      images: images.map((im) => ({ id: im.id, url: im.url, alt: im.alt, storagePath: im.storagePath })),
      variants: variants.map((v) => ({
        id: v.id,
        option1Name: v.option1Name || "Option",
        option1Value: v.option1Value,
        option2Name: v.option2Name || null,
        option2Value: v.option2Value || null,
        price: v.price === "" ? null : Number(v.price),
        stockQuantity: Number(v.stockQuantity) || 0,
        sku: v.sku || null,
      })),
    };
    if (isAdmin) {
      payload.vendorId = f.vendorId || null;
      payload.isFeatured = override?.isFeatured ?? f.isFeatured;
      payload.approvalStatus = override?.approvalStatus ?? f.approvalStatus;
      if (override?.rejectionReason !== undefined) payload.rejectionReason = override.rejectionReason;
    }
    try {
      const res = productId
        ? await api<{ product: any; message: string }>(`${base}/${productId}`, { method: "PATCH", json: payload })
        : await api<{ product: any; message: string }>(base, { method: "POST", json: payload });
      toast(res.message || "Product saved.", "success");
      router.push(listHref);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save this product.";
      setError(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!productId) return;
    if (!window.confirm("Delete or archive this product? Products that appear in past orders are archived instead of deleted.")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ message: string }>(`${base}/${productId}`, { method: "DELETE" });
      toast(res.message, "success");
      router.push(listHref);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not delete this product.";
      setError(msg);
      toast(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  async function adminFlag(action: "approve" | "reject" | "feature" | "unfeature" | "unpublish" | "publish") {
    if (!productId) return;
    try {
      if (action === "reject" && rejectReason.trim().length < 3) {
        toast("Add a short reason so the vendor knows what to fix.", "info");
        return;
      }
      const payload: Record<string, unknown> =
        action === "approve"
          ? { approvalStatus: "approved", status: "published", rejectionReason: null }
          : action === "reject"
            ? { approvalStatus: "rejected", status: "draft", rejectionReason: rejectReason.trim() }
            : action === "feature"
              ? { isFeatured: true }
              : action === "unfeature"
                ? { isFeatured: false }
                : action === "unpublish"
                  ? { status: "draft" }
                  : { status: "published" };
      const res = await api<{ message: string }>(`/api/admin/products/${productId}/flags`, { method: "PATCH", json: payload });
      toast(res.message, "success");
      await load();
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update this product.", "error");
    }
  }

  if (loading) return <div className="loading-block"><span className="spinner" /> Loading product…</div>;
  if (loadError) {
    return (
      <div className="error-block">
        {loadError}{" "}
        <Link href={listHref} className="btn-link">
          Back to products
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={save} noValidate>
      {error ? (
        <div className="notice danger mb-2" role="alert">
          {error}
        </div>
      ) : null}

      {readOnly ? (
        <div className="notice mb-2 small">Your role has read-only access to products. You can review this listing but not change it.</div>
      ) : null}
      {isAdmin && productId && !readOnly ? (
        <div className="panel card-pad mb-2">
          <div className="flex between items-center wrap gap-2">
            <div>
              <span className="eyebrow no-line">Approval &amp; visibility</span>
              <p className="small" style={{ margin: "4px 0 0" }}>
                Status: <strong style={{ textTransform: "capitalize" }}>{f.status}</strong> · Approval: <strong style={{ textTransform: "capitalize" }}>{f.approvalStatus.replace("_", " ")}</strong>
                {rejectReason ? ` · Reason on file: ${rejectReason}` : ""}
              </p>
            </div>
            <div className="flex gap-2 wrap">
              {f.approvalStatus !== "approved" ? (
                <button type="button" className="btn btn-sm" onClick={() => adminFlag("approve")}>
                  Approve &amp; publish
                </button>
              ) : null}
              {f.status === "published" ? (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => adminFlag("unpublish")}>
                  Unpublish
                </button>
              ) : (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => adminFlag("publish")}>
                  Publish
                </button>
              )}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => adminFlag(f.isFeatured ? "unfeature" : "feature")}>
                {f.isFeatured ? "Unfeature" : "Feature"}
              </button>
            </div>
          </div>
          {f.approvalStatus !== "approved" ? (
            <div className="flex gap-2 items-end wrap mt-2">
              <div className="field" style={{ margin: 0, flex: 1, minWidth: 220 }}>
                <label className="label" htmlFor="rej-reason">
                  Rejection reason (shared with vendor)
                </label>
                <input id="rej-reason" className="input" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={300} placeholder="Explain what needs to change…" />
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => adminFlag("reject")} disabled={busy}>
                Reject listing
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="checkout-grid">
        <div>
          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Product details
            </h2>
            <div className="field">
              <label className="label" htmlFor="pe-name">
                Product name *
              </label>
              <input id="pe-name" className="input" value={f.name} onChange={(e) => { set("name", e.target.value); if (!slugTouched && !isAdmin) set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80)); }} maxLength={160} required />
            </div>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="pe-cat">
                  Category *
                </label>
                <select id="pe-cat" className="select" value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)} required>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {isAdmin ? (
                <div className="field">
                  <label className="label" htmlFor="pe-vendor">
                    Seller
                  </label>
                  <select id="pe-vendor" className="select" value={f.vendorId} onChange={(e) => set("vendorId", e.target.value)}>
                    <option value="">ORVA (own label)</option>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label className="label" htmlFor="pe-slug">
                    URL slug (optional)
                  </label>
                  <input id="pe-slug" className="input" value={f.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-")); }} maxLength={90} placeholder="auto-generated from name" />
                </div>
              )}
            </div>
            {isAdmin ? (
              <div className="field">
                <label className="label" htmlFor="pe-slug">
                  URL slug
                </label>
                <input id="pe-slug" className="input" value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} maxLength={90} placeholder="auto-generated from name" />
                <span className="hint">Changing the slug changes the public product URL.</span>
              </div>
            ) : null}
            <div className="field">
              <label className="label" htmlFor="pe-short">
                Short description
              </label>
              <input id="pe-short" className="input" value={f.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} maxLength={280} placeholder="One line shown on product cards and previews" />
            </div>
            <div className="field">
              <label className="label" htmlFor="pe-desc">
                Full description
              </label>
              <textarea id="pe-desc" className="input" rows={7} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={6000} placeholder="Materials, dimensions, what makes this product special…" />
            </div>
            <div className="field">
              <label className="label" htmlFor="pe-delivery">
                Delivery &amp; product notes
              </label>
              <textarea id="pe-delivery" className="input" rows={2} value={f.deliveryInfo} onChange={(e) => set("deliveryInfo", e.target.value)} maxLength={500} placeholder="e.g. Handmade to order — dispatches in 2–3 working days." />
            </div>
            <div className="field mt-2">
              <label className="label" htmlFor="pe-brand">
                Brand (optional)
              </label>
              <input id="pe-brand" className="input" value={f.brand} onChange={(e) => set("brand", e.target.value)} maxLength={80} placeholder="e.g. Sankofa Studio — leave blank if unbranded" />
            </div>
            <div className="field mt-2">
              <div className="flex between items-center wrap gap-2">
                <label className="label" style={{ margin: 0 }}>
                  Product specifications (optional)
                </label>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => setSpecs((list) => (list.length >= 30 ? list : [...list, { label: "", value: "" }]))}
                  disabled={specs.length >= 30}
                >
                  + Add specification
                </button>
              </div>
              <span className="hint">
                Shown in the Specifications tab on the product page — e.g. Material: Cotton, Capacity: 5000 mAh, Size: 42. Up to 30 rows.
              </span>
              {specs.length > 0 ? (
                <div className="spec-editor mt-2">
                  {specs.map((s, i) => (
                    <div className="spec-editor-row" key={i}>
                      <input
                        className="input"
                        aria-label={`Specification ${i + 1} label`}
                        value={s.label}
                        onChange={(e) => setSpecs((list) => list.map((x, idx) => (idx === i ? { ...x, label: e.target.value } : x)))}
                        maxLength={60}
                        placeholder="Label (e.g. Material)"
                      />
                      <input
                        className="input"
                        aria-label={`Specification ${i + 1} value`}
                        value={s.value}
                        onChange={(e) => setSpecs((list) => list.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x)))}
                        maxLength={300}
                        placeholder="Value (e.g. 100% cotton)"
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Remove specification ${i + 1}`}
                        onClick={() => setSpecs((list) => list.filter((_, idx) => idx !== i))}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          <section className="panel card-pad mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Images
            </h2>
            <p className="muted small">Upload up to 6 images (JPG, PNG, WEBP, GIF or AVIF, max 5MB each). The first image is the cover.</p>
            {images.length > 0 ? (
              <div className="img-edit-grid">
                {images.map((im, i) => (
                  <div key={`${im.url}-${i}`} className="img-edit">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={im.url} alt={im.alt || "Product image"} />
                    {i === 0 ? <span className="badge badge-navy img-edit-cover">Cover</span> : null}
                    <div className="img-edit-btns">
                      <button type="button" onClick={() => moveImage(i, -1)} disabled={i === 0} aria-label="Move image earlier">
                        ←
                      </button>
                      <button type="button" onClick={() => moveImage(i, 1)} disabled={i === images.length - 1} aria-label="Move image later">
                        →
                      </button>
                      <button type="button" onClick={() => setImages((l) => l.filter((_, idx) => idx !== i))} aria-label="Remove image">
                        <IconTrash size={13} />
                      </button>
                    </div>
                    <input className="input" style={{ marginTop: 6, padding: "6px 8px", fontSize: "0.78rem" }} value={im.alt} onChange={(e) => setImages((l) => l.map((x, idx) => (idx === i ? { ...x, alt: e.target.value } : x)))} placeholder="Alt text" aria-label={`Alt text for image ${i + 1}`} maxLength={160} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="notice small">No images yet. Listings with clear photos are more likely to be approved and sell well.</p>
            )}
            <label className="btn btn-outline btn-sm" style={{ marginTop: 12, cursor: "pointer" }}>
              {uploading ? "Uploading…" : "Upload images"}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple hidden onChange={(e) => { onUpload(e.target.files); e.currentTarget.value = ""; }} disabled={uploading} />
            </label>
            <div className="field mt-2" style={{ maxWidth: 420 }}>
              <label className="label" htmlFor="pe-imgurl">
                …or add an image URL (https:// or uploaded path)
              </label>
              <div className="input-group">
                <input id="pe-imgurl" className="input" placeholder="/api/media/… or https://…" onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    const el = document.getElementById("pe-imgurl") as HTMLInputElement | null;
                    const url = (el?.value || "").trim();
                    if (!url) return;
                    if (!(url.startsWith("/") || url.startsWith("https://"))) {
                      toast("Image URL must start with https:// or /", "error");
                      return;
                    }
                    setImages((l) => [...l, { url, alt: f.name, storagePath: null }]);
                    if (el) el.value = "";
                  }}
                >
                  Add
                </button>
              </div>
            </div>
          </section>

          <section className="panel card-pad">
            <div className="panel-head">
              <h2 className="serif" style={{ fontWeight: 500, margin: 0 }}>
                Variants (optional)
              </h2>
              <button type="button" className="btn btn-outline btn-sm" onClick={addVariant}>
                + Add variant
              </button>
            </div>
            <p className="muted small">Use variants for sizes, colours or styles. Leave empty for a single-option product. If you add variants, the product&apos;s displayed stock is the sum of variant stock.</p>
            {variants.length === 0 ? (
              <p className="muted small" style={{ marginBottom: 0 }}>This product is sold as a single option.</p>
            ) : (
              <div className="stack mt-2">
                {variants.map((v, i) => (
                  <div key={v.id || i} className="panel card-pad" style={{ boxShadow: "none", background: "var(--cream)" }}>
                    <div className="form-row-3">
                      <div className="field">
                        <label className="label">Option 1 name</label>
                        <input className="input" value={v.option1Name} onChange={(e) => setVariant(i, { option1Name: e.target.value })} maxLength={40} placeholder="Size" />
                      </div>
                      <div className="field">
                        <label className="label">Option 1 value</label>
                        <input className="input" value={v.option1Value} onChange={(e) => setVariant(i, { option1Value: e.target.value })} maxLength={60} placeholder="Large" />
                      </div>
                      <div className="field">
                        <label className="label">Price override (GH₵)</label>
                        <input className="input" inputMode="decimal" value={v.price} onChange={(e) => setVariant(i, { price: e.target.value.replace(/[^\d.]/g, "") })} placeholder={`Default ${f.price || "0"}`} />
                      </div>
                    </div>
                    <div className="form-row-3">
                      <div className="field">
                        <label className="label">Option 2 name (optional)</label>
                        <input className="input" value={v.option2Name} onChange={(e) => setVariant(i, { option2Name: e.target.value })} maxLength={40} placeholder="Colour" />
                      </div>
                      <div className="field">
                        <label className="label">Option 2 value</label>
                        <input className="input" value={v.option2Value} onChange={(e) => setVariant(i, { option2Value: e.target.value })} maxLength={60} placeholder="Navy" />
                      </div>
                      <div className="field">
                        <label className="label">Stock</label>
                        <input className="input" inputMode="numeric" value={v.stockQuantity} onChange={(e) => setVariant(i, { stockQuantity: e.target.value.replace(/[^\d]/g, "") })} />
                      </div>
                    </div>
                    <div className="flex between items-end gap-2 wrap">
                      <div className="field" style={{ flex: 1, minWidth: 180, margin: 0 }}>
                        <label className="label">SKU (optional)</label>
                        <input className="input" value={v.sku} onChange={(e) => setVariant(i, { sku: e.target.value })} maxLength={60} />
                      </div>
                      <button type="button" className="btn-link small" style={{ color: "var(--danger)" }} onClick={() => setVariants((l) => l.filter((_, idx) => idx !== i))}>
                        Remove variant
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside>
          <section className="card summary-card mb-2">
            <h2 className="serif" style={{ fontWeight: 500, marginTop: 0 }}>
              Pricing &amp; stock
            </h2>
            <div className="field">
              <label className="label" htmlFor="pe-price">
                Selling price (GH₵) *
              </label>
              <input id="pe-price" className="input" inputMode="decimal" value={f.price} onChange={(e) => set("price", e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" required />
            </div>
            <div className="field">
              <label className="label" htmlFor="pe-compare">
                Compare-at price (GH₵, optional)
              </label>
              <input id="pe-compare" className="input" inputMode="decimal" value={f.compareAtPrice} onChange={(e) => set("compareAtPrice", e.target.value.replace(/[^\d.]/g, ""))} placeholder="Shows a strike-through and saving" />
              {f.compareAtPrice && Number(f.compareAtPrice) > Number(f.price) && Number(f.price) > 0 ? (
                <span className="hint">On sale: saves {formatMoney(Math.round((Number(f.compareAtPrice) - Number(f.price)) * 100))} ({Math.round(((Number(f.compareAtPrice) - Number(f.price)) / Number(f.compareAtPrice)) * 100)}% off)</span>
              ) : null}
            </div>
            <div className="form-row">
              <div className="field">
                <label className="label" htmlFor="pe-stock">
                  Base stock
                </label>
                <input id="pe-stock" className="input" inputMode="numeric" value={f.stockQuantity} onChange={(e) => set("stockQuantity", e.target.value.replace(/[^\d]/g, ""))} disabled={variants.length > 0} />
                {variants.length > 0 ? <span className="hint">Managed by variants.</span> : null}
              </div>
              <div className="field">
                <label className="label" htmlFor="pe-low">
                  Low-stock alert at
                </label>
                <input id="pe-low" className="input" inputMode="numeric" value={f.lowStockThreshold} onChange={(e) => set("lowStockThreshold", e.target.value.replace(/[^\d]/g, ""))} />
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="pe-sku">
                SKU (optional)
              </label>
              <input id="pe-sku" className="input" value={f.sku} onChange={(e) => set("sku", e.target.value)} maxLength={60} />
            </div>
            <div className="field">
              <label className="label" htmlFor="pe-status">
                Visibility
              </label>
              <select id="pe-status" className="select" value={f.status} onChange={(e) => set("status", e.target.value)}>
                <option value="published">Published (visible once approved)</option>
                <option value="draft">Draft (hidden, not submitted)</option>
                <option value="archived">Archived (hidden)</option>
              </select>
            </div>
            {isAdmin ? (
              <label className="check mb-2">
                <input type="checkbox" checked={f.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} /> <span>Feature on the homepage &amp; shop</span>
              </label>
            ) : (
              <p className="muted tiny">
                {productId ? "Changes to a live listing are re-submitted for ORVA review before going live." : "New listings are reviewed by ORVA before they appear in the shop."}
              </p>
            )}
            {!readOnly ? (
              <button type="submit" className="btn btn-block mt-2" disabled={busy || uploading}>
                {busy ? "Saving…" : productId ? "Save changes" : "Submit product"}
              </button>
            ) : null}
            <Link href={cancelHref} className="btn btn-ghost btn-sm btn-block mt-2">
              Cancel
            </Link>
            {productId && !readOnly ? (
              <button type="button" className="btn-link small mt-2" style={{ color: "var(--danger)", width: "100%" }} onClick={remove} disabled={busy}>
                Delete or archive this product
              </button>
            ) : null}
          </section>
          {origStatus === "rejected" && !isAdmin ? (
            <div className="notice warn small">This listing was rejected by ORVA. Update it based on the note and save to resubmit for review.</div>
          ) : null}
        </aside>
      </div>
    </form>
  );
}
