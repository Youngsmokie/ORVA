"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDate } from "@/lib/shared";
import { Stars } from "@/components/Icons";
import { useToast } from "@/components/Providers";

type Review = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  vendorReply: string | null;
  vendorReplyAt?: string | null;
  createdAt: string;
  productName: string;
  productId: string;
  productSlug: string;
  customerName?: string;
};
type Payload = { reviews: Review[]; averageRating?: number; total?: number; replied?: number };

export default function VendorReviewsPage() {
  const toast = useToast();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<Payload>("/api/vendor/reviews");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your reviews.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function send(reviewId: string) {
    if (reply.trim().length < 2) return toast("Write a short reply first.", "info");
    setBusy(true);
    try {
      const res = await api<{ message: string }>("/api/vendor/reviews", { method: "POST", json: { reviewId, reply } });
      toast(res.message || "Reply published.", "success");
      setOpenId(null);
      setReply("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not publish your reply.", "error");
    } finally {
      setBusy(false);
    }
  }

  const reviews = data?.reviews || [];
  const replied = reviews.filter((r) => r.vendorReply).length;
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;

  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Customer feedback</span>
          <h1 className="serif">Reviews.</h1>
          <p className="muted small">Reviews are left only by verified customers after delivery. Replying shows shoppers you care.</p>
        </div>
      </div>

      {loading ? (
        <div className="loading-block"><span className="spinner" /> Loading reviews…</div>
      ) : error ? (
        <div className="error-block">
          {error}{" "}
          <button type="button" className="btn-link" onClick={load}>
            Retry
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <div className="empty-state">
          <h3>No reviews yet</h3>
          <p>Once customers receive and review your products, their feedback appears here so you can respond.</p>
          <Link href="/vendor/dashboard/products" className="btn btn-outline btn-sm">
            View products
          </Link>
        </div>
      ) : (
        <>
          <div className="stat-grid mb-3">
            <div className="stat-card">
              <span className="stat-label">Average rating</span>
              <strong className="stat-value">{avg.toFixed(1)}</strong>
              <Stars value={avg} />
            </div>
            <div className="stat-card">
              <span className="stat-label">Total reviews</span>
              <strong className="stat-value">{reviews.length}</strong>
            </div>
            <div className="stat-card">
              <span className="stat-label">Replied</span>
              <strong className="stat-value">{replied}</strong>
              <span className="stat-sub">{reviews.length - replied} awaiting a reply</span>
            </div>
          </div>

          <div className="stack">
            {reviews.map((r) => (
              <article key={r.id} className="panel card-pad">
                <div className="flex between items-start wrap gap-2">
                  <div>
                    <div className="flex items-center gap-2 wrap">
                      <Stars value={r.rating} />
                      <strong>{r.title || "Verified review"}</strong>
                      {r.vendorReply ? <span className="badge badge-success">Replied</span> : <span className="badge badge-warn">Needs reply</span>}
                    </div>
                    <p className="muted tiny" style={{ margin: "4px 0 0" }}>
                      {r.customerName || "Verified customer"} on <Link href={`/product/${r.productSlug}`} target="_blank" style={{ textDecoration: "underline" }}>{r.productName}</Link> · {formatDate(r.createdAt)}
                    </p>
                  </div>
                  {!r.vendorReply && openId !== r.id ? (
                    <button type="button" className="btn btn-sm" onClick={() => { setOpenId(r.id); setReply(""); }}>
                      Reply
                    </button>
                  ) : null}
                </div>
                <p style={{ margin: "10px 0 0" }}>{r.body}</p>
                {r.vendorReply ? (
                  <div className="review-reply">
                    <strong className="small">Your reply{r.vendorReplyAt ? ` · ${formatDate(r.vendorReplyAt)}` : ""}</strong>
                    <p className="small" style={{ margin: "4px 0 0" }}>{r.vendorReply}</p>
                  </div>
                ) : null}
                {openId === r.id ? (
                  <div className="mt-2">
                    <div className="field">
                      <label className="label" htmlFor={`vr-${r.id}`}>
                        Your public reply
                      </label>
                      <textarea id={`vr-${r.id}`} className="input" rows={3} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={1200} placeholder="Thank the customer or address their concern — keep it helpful and respectful." autoFocus />
                    </div>
                    <div className="flex gap-2 wrap">
                      <button type="button" className="btn btn-sm" onClick={() => send(r.id)} disabled={busy}>
                        {busy ? "Publishing…" : "Publish reply"}
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenId(null)} disabled={busy}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
