"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ClientError } from "@/lib/client";
import { formatMoney, GHANA_REGIONS } from "@/lib/shared";
import { deliveryEstimate as estimateWindow, regionDeliverySurchargeMinor } from "@/lib/delivery";
import type { ProductDetail } from "@/lib/server/catalog";
import { useCart, useToast } from "@/components/Providers";
import {
  IconArrowLeft,
  IconArrowRight,
  IconBolt,
  IconCheck,
  IconClose,
  IconHeart,
  IconRefresh,
  IconShield,
  IconStar,
  IconTruck,
  Stars,
} from "@/components/Icons";

export type ProductReviewContext = { canReview: boolean; alreadyReviewed: boolean; reason?: string | null };

export type ProductDeliveryContext = {
  estimate: string;
  returnDays: number;
  pickupEnabled: boolean;
  deliveryNote: string;
  deliveryFeeMinor: number;
  freeDeliveryThresholdMinor: number;
  regionSurcharges?: Record<string, number> | null;
};

type Tab = "details" | "specs" | "reviews" | "delivery";

function discountPct(priceMinor: number, compareAtMinor: number | null): number {
  if (!compareAtMinor || compareAtMinor <= priceMinor) return 0;
  return Math.round(((compareAtMinor - priceMinor) / compareAtMinor) * 100);
}

export function ProductDetailClient({
  product,
  saved: initialSaved,
  signedIn,
  review,
  delivery,
}: {
  product: ProductDetail;
  saved: boolean;
  signedIn: boolean;
  review?: ProductReviewContext | null;
  delivery: ProductDeliveryContext;
}) {
  const router = useRouter();
  const toast = useToast();
  const { bump, openCart } = useCart();
  const [saved, setSaved] = useState(initialSaved);
  const [activeImage, setActiveImage] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [sel1, setSel1] = useState<string>("");
  const [sel2, setSel2] = useState<string>("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState<"add" | "buy" | null>(null);
  const [tab, setTab] = useState<Tab>("details");
  const [pdpRegion, setPdpRegion] = useState("Greater Accra");
  const [showReview, setShowReview] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewDone, setReviewDone] = useState(false);
  const touchX = useRef<number | null>(null);
  const reviewRef = useRef<HTMLDivElement>(null);

  const variants = product.variants;
  const hasVariants = variants.length > 0;
  const option1Name = variants[0]?.option1Name || "Option";
  const hasOption2 = variants.some((v) => v.option2Value);
  const option2Name = variants.find((v) => v.option2Name)?.option2Name || "Style";

  const options1 = useMemo(() => Array.from(new Set(variants.map((v) => v.option1Value).filter(Boolean))), [variants]);
  const options2 = useMemo(() => Array.from(new Set(variants.map((v) => v.option2Value).filter((x): x is string => Boolean(x)))), [variants]);

  const selectedVariant = useMemo(() => {
    if (!hasVariants) return null;
    if (!sel1) return null;
    return variants.find((v) => v.option1Value === sel1 && (!hasOption2 || (v.option2Value || "") === sel2)) || null;
  }, [variants, hasVariants, sel1, sel2, hasOption2]);

  const needsSelection = hasVariants && (!sel1 || (hasOption2 && !sel2));
  const effectiveStock = selectedVariant ? selectedVariant.stockQuantity : product.stockQuantity;
  const canAdd = (!hasVariants || selectedVariant !== null) && effectiveStock > 0;
  const maxQty = Math.max(1, Math.min(10, effectiveStock || 1));

  const images = useMemo(
    () =>
      product.images.length > 0
        ? product.images
        : product.imageUrl
          ? [{ id: "primary", url: product.imageUrl, alt: product.name, sortOrder: 0 }]
          : [{ id: "ph", url: "/images/placeholder.svg", alt: product.name, sortOrder: 0 }],
    [product.images, product.imageUrl, product.name],
  );

  /* ------------------------------------------------------------ pricing --- */
  const activeVariants = variants.filter((v) => v.isActive);
  const minVariantPrice = activeVariants.length ? Math.min(...activeVariants.map((v) => v.priceMinor ?? product.priceMinor)) : product.priceMinor;
  const maxVariantPrice = activeVariants.length ? Math.max(...activeVariants.map((v) => v.priceMinor ?? product.priceMinor)) : product.priceMinor;
  const effectivePrice = selectedVariant ? (selectedVariant.priceMinor ?? product.priceMinor) : hasVariants ? minVariantPrice : product.priceMinor;
  const priceOverride = selectedVariant?.priceMinor ?? null;
  const compareEligible = !selectedVariant || priceOverride === null;
  const displayCompare = compareEligible && product.compareAtPriceMinor && product.compareAtPriceMinor > effectivePrice ? product.compareAtPriceMinor : null;
  const displayDiscount = displayCompare ? discountPct(effectivePrice, displayCompare) : 0;
  const priceRangeLabel = needsSelection && maxVariantPrice > minVariantPrice ? "From " : "";

  const pricingRows = useMemo(
    () =>
      variants
        .filter((v) => v.isActive)
        .map((v) => ({
          id: v.id,
          label: v.option2Value ? `${v.option1Value} / ${v.option2Value}` : v.option1Value,
          priceMinor: v.priceMinor,
        }))
        .sort((a, b) => a.priceMinor !== b.priceMinor && a.priceMinor !== null && b.priceMinor !== null ? a.priceMinor - b.priceMinor : 0),
    [variants],
  );

  /* --------------------------------------------------------- delivery ------ */
  const eta = useMemo(() => estimateWindow(delivery.estimate), [delivery.estimate]);
  const regionFee = regionDeliverySurchargeMinor(pdpRegion, delivery.regionSurcharges);
  const lineSubtotal = effectivePrice * qty;
  const freeStandard = delivery.freeDeliveryThresholdMinor > 0 && lineSubtotal >= delivery.freeDeliveryThresholdMinor;
  const standardFee = freeStandard ? 0 : delivery.deliveryFeeMinor;
  const pdpDeliveryFee = standardFee + regionFee;

  /* ---------------------------------------------------------- lightbox ---- */
  const closeLightbox = useCallback(() => setLightbox(false), []);
  const showPrev = useCallback(() => setActiveImage((i) => (i - 1 + images.length) % images.length), [images.length]);
  const showNext = useCallback(() => setActiveImage((i) => (i + 1) % images.length), [images.length]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") showPrev();
      else if (e.key === "ArrowRight") showNext();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [lightbox, closeLightbox, showPrev, showNext]);

  function pickOption1(v: string) {
    setSel1(v);
    setQty(1);
    if (hasOption2) {
      // Keep the second option only if the combination is available; otherwise clear it.
      const still = variants.some((x) => x.option1Value === v && x.option2Value === sel2 && x.isActive && x.stockQuantity > 0);
      if (!still) setSel2("");
    }
  }

  function option1Available(v: string): boolean {
    return variants.some((x) => x.isActive && x.option1Value === v && x.stockQuantity > 0 && (!hasOption2 || !sel2 || x.option2Value === sel2));
  }

  function option2Available(v: string): boolean {
    return variants.some((x) => x.isActive && x.option2Value === v && x.stockQuantity > 0 && (!sel1 || x.option1Value === sel1));
  }

  async function addToBag(buyNow: boolean) {
    if (hasVariants && !sel1) {
      toast(`Please choose a ${option1Name.toLowerCase()}.`, "info");
      return;
    }
    if (hasOption2 && !sel2) {
      toast(`Please choose a ${option2Name.toLowerCase()}.`, "info");
      return;
    }
    if (hasVariants && !selectedVariant) {
      toast("That combination is not available. Please choose another option.", "error");
      return;
    }
    setBusy(buyNow ? "buy" : "add");
    try {
      await api("/api/cart", {
        method: "POST",
        json: { productId: product.id, variantId: selectedVariant?.id || null, quantity: qty },
      });
      bump();
      if (buyNow) {
        router.push("/checkout");
      } else {
        toast(`${product.name} added to your bag.`, "success");
        openCart();
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add this item to your bag.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function toggleWish() {
    if (!signedIn) {
      toast("Sign in to save items to your wishlist.", "info");
      router.push(`/login?next=/product/${product.slug}`);
      return;
    }
    try {
      const res = await api<{ favorited: boolean }>("/api/wishlist", { method: "POST", json: { productId: product.id } });
      setSaved(res.favorited);
      toast(res.favorited ? "Saved to your wishlist." : "Removed from your wishlist.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update your wishlist.", "error");
    }
  }

  async function share() {
    const url = typeof window !== "undefined" ? `${window.location.origin}/product/${product.slug}` : `/product/${product.slug}`;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: product.name, text: product.shortDescription || undefined, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast("Product link copied — share it with friends.", "success");
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      toast("Could not copy the link automatically — copy it from the address bar.", "info");
    }
  }

  function goToReviews() {
    setTab("reviews");
    if (review?.canReview && !review.alreadyReviewed && !reviewDone) setShowReview(true);
    window.setTimeout(() => reviewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    setReviewError(null);
    if (reviewRating < 1) {
      setReviewError("Please choose a star rating.");
      return;
    }
    if (reviewBody.trim().length < 3) {
      setReviewError("Please write a short review (at least a few words).");
      return;
    }
    setReviewBusy(true);
    try {
      await api("/api/account", {
        method: "PATCH",
        json: { action: "review", productId: product.id, rating: reviewRating, title: reviewTitle.trim(), body: reviewBody.trim() },
      });
      setReviewDone(true);
      setShowReview(false);
      setReviewTitle("");
      setReviewBody("");
      toast("Thank you — your review is now published.", "success");
      router.refresh();
    } catch (err) {
      setReviewError(err instanceof ClientError || err instanceof Error ? err.message : "Could not publish your review.");
    } finally {
      setReviewBusy(false);
    }
  }

  /* ---------------------------------------------------------- tabs -------- */
  const specs = product.specifications || [];
  const highlights = specs.slice(0, 4);
  const hasDescription = Boolean(product.description && product.description.trim());
  const paragraphs = hasDescription ? product.description.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean) : [];
  const basicSpecs: { label: string; value: string }[] = [
    ...(product.brand ? [{ label: "Brand", value: product.brand }] : []),
    ...specs,
    { label: "SKU", value: product.sku || product.id },
    { label: "Category", value: product.categoryName },
    { label: "Sold by", value: product.vendor ? product.vendor.name : "ORVA" },
  ];
  const stockLabel = hasVariants && !selectedVariant ? "Choose options to see availability" : effectiveStock > 0 ? "In stock" : "Out of stock";
  const stockOk = !(hasVariants && !selectedVariant) && effectiveStock > 0;

  return (
    <>
      <div className="pdp">
        {/* ----------------------------------------------------- gallery --- */}
        <div className="pdp-gallery">
          <div
            className="gallery-main"
            onClick={() => setLightbox(true)}
            onTouchStart={(e) => {
              touchX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchX.current === null) return;
              const dx = (e.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
              touchX.current = null;
              if (Math.abs(dx) < 40 || images.length < 2) return;
              if (dx < 0) showNext();
              else showPrev();
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={images[activeImage]?.url}
              alt={images[activeImage]?.alt || `${product.name} — view ${activeImage + 1}`}
            />
            <span className="gallery-count" aria-hidden="true">
              {activeImage + 1} / {images.length}
            </span>
            <button
              type="button"
              className="gallery-expand"
              aria-label="Open larger image viewer"
              onClick={(e) => {
                e.stopPropagation();
                setLightbox(true);
              }}
            >
              View larger
            </button>
            {images.length > 1 ? (
              <>
                <button type="button" className="gallery-arrow prev" aria-label="Previous image" onClick={(e) => { e.stopPropagation(); showPrev(); }}>
                  <IconArrowLeft size={18} />
                </button>
                <button type="button" className="gallery-arrow next" aria-label="Next image" onClick={(e) => { e.stopPropagation(); showNext(); }}>
                  <IconArrowRight size={18} />
                </button>
              </>
            ) : null}
          </div>
          <p className="gallery-hint muted tiny">Click or tap to view full screen</p>
          {images.length > 1 ? (
            <div className="gallery-thumbs" role="tablist" aria-label="Product images">
              {images.map((im, i) => (
                <button key={im.id || i} type="button" role="tab" aria-selected={i === activeImage} className={i === activeImage ? "active" : ""} onClick={() => setActiveImage(i)} aria-label={`Show image ${i + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.url} alt={im.alt || `${product.name} thumbnail ${i + 1}`} />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* ------------------------------------------------------- info --- */}
        <div className="pdp-info">
          <div className="flex items-center gap-2 wrap">
            <Link href={`/shop?category=${product.categorySlug}`} className="eyebrow no-line">
              {product.categoryName}
            </Link>
            {product.isNew ? <span className="badge badge-gold">New</span> : null}
            {displayDiscount > 0 ? <span className="badge badge-navy">Save {displayDiscount}%</span> : null}
          </div>
          <h1>{product.name}</h1>
          {product.shortDescription ? <p className="pdp-desc">{product.shortDescription}</p> : null}

          <div className="pdp-meta-row">
            {product.ratingCount > 0 ? (
              <div className="flex items-center gap-2 wrap small">
                <Stars value={product.ratingAvg} />
                <span className="strong">{product.ratingAvg.toFixed(1)}</span>
                <button type="button" className="btn-link small" onClick={goToReviews}>
                  ({product.ratingCount} review{product.ratingCount === 1 ? "" : "s"})
                </button>
              </div>
            ) : (
              <button type="button" className="btn-link small muted" onClick={goToReviews}>
                Be the first to review
              </button>
            )}
            {product.soldCount > 0 ? <span className="small muted">{product.soldCount} sold</span> : null}
            {product.brand ? <span className="small muted">Brand: <strong>{product.brand}</strong></span> : null}
            <button type="button" className="btn-link small muted pdp-share" onClick={share}>
              Share
            </button>
          </div>

          <div className="pdp-price">
            <span className="strong">
              {priceRangeLabel}
              {formatMoney(effectivePrice)}
            </span>
            {displayCompare ? <span className="price-was">{formatMoney(displayCompare)}</span> : null}
            {displayDiscount > 0 ? <span className="price-off">−{displayDiscount}%</span> : null}
          </div>
          <div className="flex items-center gap-2 wrap small">
            <span className={stockOk ? "stock-state ok" : "stock-state bad"}>{stockLabel}</span>
            {selectedVariant && effectiveStock > 0 && effectiveStock <= (product.lowStockThreshold || 5) ? <span className="stock-note">Only {effectiveStock} left</span> : null}
            {!selectedVariant && product.inStock && product.lowStock ? <span className="stock-note">Only {product.stockQuantity} left</span> : null}
          </div>

          {/* ------------------------------------------ variation selectors */}
          {hasVariants ? (
            <>
              <div className="option-group">
                <div className="label">
                  <span>
                    {option1Name}: <span className="muted">{sel1 || "Choose"}</span>
                  </span>
                </div>
                <div className="option-btns" role="group" aria-label={option1Name}>
                  {options1.map((v) => {
                    const available = option1Available(v);
                    return (
                      <button
                        key={v}
                        type="button"
                        className={`option-btn ${sel1 === v ? "active" : ""}`}
                        disabled={!available}
                        onClick={() => pickOption1(v)}
                        aria-pressed={sel1 === v}
                        title={available ? undefined : `${v} is out of stock${sel2 ? ` with ${option2Name} ${sel2}` : ""}`}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              </div>
              {hasOption2 ? (
                <div className="option-group">
                  <div className="label">
                    <span>
                      {option2Name}: <span className="muted">{sel2 || "Choose"}</span>
                    </span>
                  </div>
                  <div className="option-btns" role="group" aria-label={option2Name}>
                    {options2.map((v) => {
                      const available = option2Available(v);
                      return (
                        <button
                          key={v}
                          type="button"
                          className={`option-btn ${sel2 === v ? "active" : ""}`}
                          disabled={!available}
                          onClick={() => {
                            setSel2(v);
                            setQty(1);
                          }}
                          aria-pressed={sel2 === v}
                          title={available ? undefined : `${v} is not available with the selected ${option1Name.toLowerCase()}`}
                        >
                          {v}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              {selectedVariant ? (
                <p className="option-summary small">
                  <IconCheck size={15} /> <span>Selected: <strong>{selectedVariant.option1Value}{selectedVariant.option2Value ? ` / ${selectedVariant.option2Value}` : ""}</strong></span>
                  {selectedVariant.stockQuantity > 0 ? <span className="muted">· {selectedVariant.stockQuantity} in stock</span> : <span className="muted">· out of stock</span>}
                </p>
              ) : (
                <p className="muted small" style={{ marginTop: 6 }}>
                  Select {hasOption2 ? "an option from each group" : `a ${option1Name.toLowerCase()}`} to see live price and stock.
                </p>
              )}
              {pricingRows.length > 1 ? (
                <details className="variant-table">
                  <summary>Compare all {pricingRows.length} options</summary>
                  <table className="spec-table">
                    <thead>
                      <tr>
                        <th>{hasOption2 ? `${option1Name} / ${option2Name}` : option1Name}</th>
                        <th>Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pricingRows.map((r) => (
                        <tr key={r.id}>
                          <td>{r.label}</td>
                          <td>{r.priceMinor === null ? "Standard price" : formatMoney(r.priceMinor)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              ) : null}
            </>
          ) : null}

          {/* ------------------------------------------------------ quantity */}
          <div className="option-group">
            <div className="label">
              <span>Quantity</span>
              {effectiveStock > 0 && !needsSelection ? <span className="muted small">{effectiveStock} available</span> : null}
            </div>
            <div className="qty" style={{ width: "fit-content" }}>
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1 || !canAdd} aria-label="Decrease quantity">
                −
              </button>
              <span aria-live="polite">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={qty >= maxQty || !canAdd} aria-label="Increase quantity">
                +
              </button>
            </div>
          </div>

          {/* ------------------------------------------------------- actions */}
          <div className="pdp-buy">
            <button type="button" className="btn" disabled={!canAdd || busy !== null} onClick={() => addToBag(false)}>
              {busy === "add" ? "Adding…" : effectiveStock <= 0 && !needsSelection ? "Sold out" : needsSelection ? "Select options" : "Add to bag"}
            </button>
            <button type="button" className="btn btn-outline" disabled={!canAdd || busy !== null} onClick={() => addToBag(true)}>
              {busy === "buy" ? "Preparing…" : "Buy it now"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={toggleWish} aria-pressed={saved} aria-label={saved ? "Remove from wishlist" : "Save to wishlist"} style={{ flex: "0 0 auto", minWidth: 52 }}>
              <IconHeart filled={saved} />
            </button>
          </div>

          {/* -------------------------------------------- delivery estimate */}
          <div className="pdp-delivery">
            <div className="pdp-delivery-head">
              <IconTruck />
              <div className="grow">
                <strong>Delivery &amp; returns</strong>
                <span className="muted tiny" style={{ display: "block" }}>
                  Change your region to see the delivery fee for this item.
                </span>
              </div>
              <label className="sr-only" htmlFor="pdp-region">
                Delivery region
              </label>
              <select id="pdp-region" className="select select-sm" value={pdpRegion} onChange={(e) => setPdpRegion(e.target.value)} aria-label="Delivery region">
                {GHANA_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <ul className="pdp-delivery-list">
              <li>
                <span>Estimated delivery to {pdpRegion}</span>
                <strong>{eta.label}</strong>
              </li>
              <li>
                <span>Delivery fee (this item{qty > 1 ? "s" : ""})</span>
                <strong>
                  {freeStandard ? (
                    <>
                      <span className="price-was">{formatMoney(delivery.deliveryFeeMinor)}</span> Free standard{regionFee > 0 ? ` + ${formatMoney(regionFee)} regional` : ""}
                    </>
                  ) : pdpDeliveryFee === 0 ? (
                    "Free"
                  ) : (
                    formatMoney(pdpDeliveryFee)
                  )}
                </strong>
              </li>
              <li>
                <span>Returns</span>
                <strong>
                  {delivery.returnDays > 0 ? `${delivery.returnDays}-day returns` : "See returns policy"} ·{" "}
                  <Link href="/policies/returns" style={{ textDecoration: "underline" }}>
                    details
                  </Link>
                </strong>
              </li>
              {delivery.pickupEnabled ? (
                <li>
                  <span>Pickup</span>
                  <strong>Available at checkout — free</strong>
                </li>
              ) : null}
            </ul>
            {delivery.deliveryNote ? <p className="muted tiny" style={{ margin: "8px 0 0" }}>{delivery.deliveryNote}</p> : null}
            {product.deliveryInfo ? <p className="small" style={{ margin: "8px 0 0" }}><strong>From the seller:</strong> {product.deliveryInfo}</p> : null}
          </div>

          <div className="pdp-perks">
            <div className="pdp-perk">
              <IconShield />
              <div>
                <strong>Secure Paystack checkout</strong>
                <span className="small">Card, mobile money &amp; bank — verified server-side.</span>
              </div>
            </div>
            <div className="pdp-perk">
              <IconTruck />
              <div>
                <strong>Reliable delivery</strong>
                <span className="small">Carefully packed and dispatched quickly across Ghana.</span>
              </div>
            </div>
            <div className="pdp-perk">
              <IconRefresh />
              <div>
                <strong>Easy returns</strong>
                <span className="small">See our returns policy for eligibility and timelines.</span>
              </div>
            </div>
            <div className="pdp-perk">
              <IconBolt />
              <div>
                <strong>Verified vendors</strong>
                <span className="small">Every seller is reviewed before going live.</span>
              </div>
            </div>
          </div>

          {product.vendor ? (
            <div className="card card-pad mt-3 pdp-vendor">
              <span className="vendor-avatar" style={{ width: 54, height: 54 }}>
                {product.vendor.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.vendor.logoUrl} alt="" />
                ) : (
                  product.vendor.name.slice(0, 1)
                )}
              </span>
              <div className="grow">
                <span className="eyebrow no-line">Sold by</span>
                <h3 className="serif" style={{ fontSize: "1.3rem", lineHeight: 1.2 }}>
                  {product.vendor.name}
                </h3>
                <p className="muted small" style={{ margin: 0 }}>
                  {product.vendor.location}
                  {product.vendor.location ? " · " : ""}on ORVA since {new Date(product.vendor.memberSince).getFullYear()} · {product.vendor.productCount} product{product.vendor.productCount === 1 ? "" : "s"}
                </p>
              </div>
              <Link href={`/vendors/${product.vendor.slug}`} className="btn btn-outline btn-sm">
                Visit store <span className="arrow">→</span>
              </Link>
            </div>
          ) : (
            <p className="muted small mt-2">Sold directly by ORVA.</p>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ tabs: details / specs / reviews / delivery */}
      <section className="section pt-0" aria-label="Product information">
        <div className="tabs-nav" role="tablist">
          {(
            [
              ["details", "Description"],
              ["specs", `Specifications${specs.length ? ` (${specs.length})` : ""}`],
              ["reviews", `Reviews (${product.ratingCount})`],
              ["delivery", "Delivery & returns"],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>

        {tab === "details" ? (
          <div className="pdp-tab-panel" role="tabpanel">
            <div className="pdp-tab-grid">
              <div>
                <h3 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500, marginTop: 0 }}>
                  About this piece
                </h3>
                {paragraphs.length > 0 ? (
                  paragraphs.map((p, i) => (
                    <p key={i} className="pdp-body-text">
                      {p}
                    </p>
                  ))
                ) : (
                  <p className="muted">{product.shortDescription || "The seller has not added a full description for this piece yet. Message ORVA support if you need more details."}</p>
                )}
                {product.deliveryInfo ? (
                  <div className="notice mt-3 small">
                    <strong>Delivery note:</strong> {product.deliveryInfo}
                  </div>
                ) : null}
              </div>
              {highlights.length > 0 ? (
                <aside className="card card-pad">
                  <h4 className="serif" style={{ fontSize: "1.25rem", marginTop: 0 }}>
                    At a glance
                  </h4>
                  <ul className="spec-list">
                    {highlights.map((s, i) => (
                      <li key={i}>
                        <span>{s.label}</span>
                        <strong>{s.value}</strong>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="btn-link small mt-2" onClick={() => setTab("specs")}>
                    See full specifications →
                  </button>
                </aside>
              ) : null}
            </div>
          </div>
        ) : null}

        {tab === "specs" ? (
          <div className="pdp-tab-panel" role="tabpanel">
            <div className="pdp-tab-grid">
              <div>
                <h3 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500, marginTop: 0 }}>
                  Specifications
                </h3>
                <div className="table-wrap">
                  <table className="spec-table">
                    <tbody>
                      {basicSpecs.map((s, i) => (
                        <tr key={`${s.label}-${i}`}>
                          <th scope="row">{s.label}</th>
                          <td>{s.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {specs.length === 0 ? (
                  <p className="muted small mt-2">
                    The seller has not listed detailed specifications for this product yet. Ask ORVA support if you need a specific measurement or compatibility detail.
                  </p>
                ) : null}
              </div>
              <aside className="card card-pad">
                <h4 className="serif" style={{ fontSize: "1.25rem", marginTop: 0 }}>
                  Need more detail?
                </h4>
                <p className="muted small">Ask the ORVA shopping assistant or request a human agent — we can check with the seller.</p>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => window.dispatchEvent(new CustomEvent("orva:open-chat"))}>
                  Ask a question
                </button>
              </aside>
            </div>
          </div>
        ) : null}

        {tab === "reviews" ? (
          <div className="pdp-tab-panel" role="tabpanel" ref={reviewRef}>
            <div className="pdp-tab-grid">
              <div>
                <div className="flex between items-center wrap gap-2">
                  <h3 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500, margin: 0 }}>
                    Customer reviews
                  </h3>
                  {signedIn && review?.canReview && !review.alreadyReviewed && !reviewDone ? (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowReview((v) => !v)}>
                      {showReview ? "Close form" : "Write a review"}
                    </button>
                  ) : null}
                </div>

                {showReview && signedIn && review?.canReview && !review.alreadyReviewed ? (
                  <form className="review-form card card-pad mt-2" onSubmit={submitReview}>
                    <h4 className="serif" style={{ fontSize: "1.3rem", marginTop: 0 }}>
                      Share your experience with {product.name}
                    </h4>
                    <div className="field">
                      <span className="label">Your rating *</span>
                      <div className="rating-input" role="radiogroup" aria-label="Your rating">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            role="radio"
                            aria-checked={reviewRating === n}
                            aria-label={`${n} star${n === 1 ? "" : "s"}`}
                            className={n <= reviewRating ? "on" : ""}
                            onClick={() => setReviewRating(n)}
                          >
                            <IconStar size={24} filled={n <= reviewRating} />
                          </button>
                        ))}
                        {reviewRating > 0 ? <span className="muted small">{["", "Poor", "Fair", "Good", "Very good", "Excellent"][reviewRating]}</span> : null}
                      </div>
                    </div>
                    <div className="field mt-2">
                      <label className="label" htmlFor="rev-title">
                        Review headline (optional)
                      </label>
                      <input id="rev-title" className="input" value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} maxLength={120} placeholder="Sum up your experience in a few words" />
                    </div>
                    <div className="field mt-2">
                      <label className="label" htmlFor="rev-body">
                        Your review *
                      </label>
                      <textarea id="rev-body" className="input" rows={4} value={reviewBody} onChange={(e) => setReviewBody(e.target.value)} maxLength={1500} placeholder="What did you like? How was the quality, fit and delivery?" />
                    </div>
                    {reviewError ? (
                      <p className="field-error" role="alert">
                        {reviewError}
                      </p>
                    ) : null}
                    <div className="flex gap-2 mt-2 wrap">
                      <button type="submit" className="btn btn-sm" disabled={reviewBusy}>
                        {reviewBusy ? "Publishing…" : "Publish review"}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowReview(false)} disabled={reviewBusy}>
                        Cancel
                      </button>
                    </div>
                    <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
                      Your review is published with a “Verified purchase” badge. Please keep it respectful and relevant to the product.
                    </p>
                  </form>
                ) : null}

                {!signedIn ? (
                  <p className="muted small mt-2">
                    Bought this piece?{" "}
                    <Link href={`/login?next=/product/${product.slug}`} style={{ textDecoration: "underline" }}>
                      Sign in
                    </Link>{" "}
                    to write a review after delivery.
                  </p>
                ) : reviewDone || review?.alreadyReviewed ? (
                  <p className="notice success small mt-2">
                    <IconCheck size={15} /> Thanks — you have already reviewed this product.
                  </p>
                ) : signedIn && review && !review.canReview ? (
                  <p className="muted small mt-2">{review.reason || `Only customers who have purchased and received this product can review it.`}</p>
                ) : null}

                {product.reviews.length === 0 ? (
                  <div className="empty-state compact">
                    <h3>No reviews yet</h3>
                    <p>Reviews come from verified ORVA customers after their order is paid and delivered.</p>
                  </div>
                ) : (
                  product.reviews.map((r) => (
                    <article key={r.id} className="review">
                      <div className="review-head">
                        <Stars value={r.rating} />
                        <strong>{r.title || "Verified review"}</strong>
                        {r.verified ? <span className="badge badge-success">Verified purchase</span> : null}
                        <span className="muted tiny" style={{ marginLeft: "auto" }}>
                          {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                        </span>
                      </div>
                      <p style={{ margin: "4px 0 6px" }}>{r.body}</p>
                      <span className="muted small">— {r.customerName}</span>
                      {r.vendorReply ? (
                        <div className="review-reply">
                          <strong className="small">Reply from {product.vendorName || "ORVA"}</strong>
                          <p className="small" style={{ margin: "4px 0 0" }}>
                            {r.vendorReply}
                          </p>
                        </div>
                      ) : null}
                    </article>
                  ))
                )}
              </div>
              <aside className="card card-pad">
                <div className="rating-summary">
                  <div>
                    <div className="rating-big">{product.ratingAvg.toFixed(1)}</div>
                    <Stars value={product.ratingAvg} size={16} />
                    <p className="muted small" style={{ margin: "6px 0 0" }}>
                      {product.ratingCount} rating{product.ratingCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="rating-bars">
                    {[5, 4, 3, 2, 1].map((star) => {
                      const count = Number(product.ratingBreakdown?.[star] || 0);
                      const pct = product.ratingCount > 0 ? Math.round((count / product.ratingCount) * 100) : 0;
                      return (
                        <div key={star} className="rating-bar">
                          <span>{star}★</span>
                          <span className="track">
                            <span className="fill" style={{ width: `${pct}%` }} />
                          </span>
                          <span>{count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {product.reviews.some((r) => r.verified) ? (
                  <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
                    Only shoppers with a paid, fulfilled order can leave a review — look for the “Verified purchase” badge.
                  </p>
                ) : null}
              </aside>
            </div>
          </div>
        ) : null}

        {tab === "delivery" ? (
          <div className="pdp-tab-panel" role="tabpanel">
            <div className="pdp-tab-grid">
              <div className="pdp-prose">
                <h3>Delivery</h3>
                <p>
                  {product.deliveryInfo || delivery.deliveryNote || "Orders are carefully packed and dispatched promptly after payment is confirmed. Delivery timelines are shared once your order is on the way."}
                </p>
                <p>
                  Standard delivery is {delivery.deliveryFeeMinor > 0 ? formatMoney(delivery.deliveryFeeMinor) : "free"}
                  {delivery.freeDeliveryThresholdMinor > 0 ? (
                    <>
                      {" "}
                      and becomes free on orders of {formatMoney(delivery.freeDeliveryThresholdMinor)} or more
                    </>
                  ) : null}
                  . Deliveries outside Greater Accra carry a regional surcharge shown before you pay. Estimated delivery: <strong>{eta.label}</strong> ({delivery.estimate || `${eta.minDays}–${eta.maxDays} business days`}).
                </p>
                {delivery.pickupEnabled ? <p>Pickup is available at checkout — no delivery fee is charged for pickup orders.</p> : null}
                <p>
                  You can follow every order from your ORVA account, or track a guest order with your order number and email.
                </p>
                <h3>Returns &amp; refunds</h3>
                <p>
                  If something isn&apos;t right, contact ORVA support from your order page.{" "}
                  {delivery.returnDays > 0 ? (
                    <>Eligible items can be returned within {delivery.returnDays} day{delivery.returnDays === 1 ? "" : "s"} of delivery, subject to our </>
                  ) : (
                    <>Returns are subject to our </>
                  )}
                  <Link href="/policies/returns">Returns &amp; Refunds Policy</Link>.
                </p>
                <h3>Payment</h3>
                <p>Payments are processed securely by Paystack. Orders are only marked paid after the payment is verified on our server.</p>
              </div>
              <aside className="card card-pad">
                <IconTruck />
                <h4 className="serif" style={{ fontSize: "1.25rem", margin: "10px 0 6px" }}>
                  Estimated delivery
                </h4>
                <p className="small">
                  Order today and the estimated arrival is <strong>{eta.label}</strong>. Business days exclude weekends and public holidays.
                </p>
                <Link href="/policies/shipping" className="btn-link small">
                  Read the shipping policy →
                </Link>
              </aside>
            </div>
          </div>
        ) : null}
      </section>

      {/* -------------------------------------------------------- lightbox */}
      {lightbox ? (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${product.name} image viewer`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightbox(false);
          }}
        >
          <button type="button" className="lightbox-close" onClick={() => setLightbox(false)} aria-label="Close image viewer">
            <IconClose size={22} />
          </button>
          {images.length > 1 ? (
            <button type="button" className="lightbox-nav prev" onClick={showPrev} aria-label="Previous image">
              <IconArrowLeft size={22} />
            </button>
          ) : null}
          <figure className="lightbox-figure">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[activeImage]?.url} alt={images[activeImage]?.alt || product.name} />
            <figcaption>
              {activeImage + 1} / {images.length}
              {images[activeImage]?.alt ? ` · ${images[activeImage].alt}` : ""}
            </figcaption>
          </figure>
          {images.length > 1 ? (
            <button type="button" className="lightbox-nav next" onClick={showNext} aria-label="Next image">
              <IconArrowRight size={22} />
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
