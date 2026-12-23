"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMoney } from "@/lib/shared";
import type { ProductCard as PC } from "@/lib/server/catalog";
import { api } from "@/lib/client";
import { useCart, useToast } from "@/components/Providers";
import { IconHeart, Stars } from "@/components/Icons";

export function ProductCard({ product, saved = false, compact = false }: { product: PC; saved?: boolean; compact?: boolean }) {
  const toast = useToast();
  const { bump, openCart } = useCart();
  const [isSaved, setIsSaved] = useState(saved);
  const [adding, setAdding] = useState(false);

  async function toggleWish(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      const res = await api<{ favorited: boolean }>("/api/wishlist", { method: "POST", json: { productId: product.id } });
      setIsSaved(res.favorited);
      toast(res.favorited ? "Saved to your wishlist." : "Removed from your wishlist.", "success");
    } catch (err) {
      const status = (err as any)?.status;
      toast(status === 401 ? "Sign in to save items to your wishlist." : err instanceof Error ? err.message : "Could not update wishlist.", status === 401 ? "info" : "error");
    }
  }

  async function quickAdd(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setAdding(true);
    try {
      await api("/api/cart", { method: "POST", json: { productId: product.id, quantity: 1 } });
      bump();
      toast(`${product.name} added to your bag.`, "success");
      openCart();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add to bag.";
      toast(/option|variation|variant/i.test(msg) ? "This piece comes in options — choose one on its page." : msg, "error");
    } finally {
      setAdding(false);
    }
  }

  const img = product.imageUrl || "/images/placeholder.svg";
  return (
    <article className={`pcard ${!product.inStock ? "out-of-stock" : ""}`}>
      <div className="pcard-media">
        <Link href={`/product/${product.slug}`} aria-label={product.name}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt={product.name} loading="lazy" />
        </Link>
        <div className="pcard-badges">
          {!product.inStock ? <span className="badge badge-muted">Sold out</span> : null}
          {product.inStock && product.discountPercent > 0 ? <span className="badge badge-navy">−{product.discountPercent}%</span> : null}
          {product.inStock && product.isNew && product.discountPercent === 0 ? <span className="badge badge-gold">New</span> : null}
          {product.inStock && product.lowStock ? <span className="badge badge-warn">Only {product.stockQuantity} left</span> : null}
        </div>
        <button type="button" className={`pcard-wish ${isSaved ? "saved" : ""}`} aria-label={isSaved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`} aria-pressed={isSaved} onClick={toggleWish}>
          <IconHeart filled={isSaved} />
        </button>
        <div className="pcard-quick">
          {product.inStock && product.variantCount > 0 ? (
            <Link href={`/product/${product.slug}`} className="btn btn-light btn-sm btn-block">
              Choose options
            </Link>
          ) : product.inStock ? (
            <button type="button" className="btn btn-light btn-sm btn-block" disabled={adding} onClick={quickAdd}>
              {adding ? "Adding…" : "Add to bag"}
            </button>
          ) : (
            <Link href={`/product/${product.slug}`} className="btn btn-light btn-sm btn-block">
              View details
            </Link>
          )}
        </div>
      </div>
      <div className="pcard-body">
        <span className="pcard-vendor">{product.vendorName || "ORVA"}</span>
        <Link href={`/product/${product.slug}`} className="pcard-name">
          {product.name}
        </Link>
        <div className="pcard-price">
          <span>{formatMoney(product.priceMinor)}</span>
          {product.compareAtPriceMinor && product.compareAtPriceMinor > product.priceMinor ? <span className="price-was">{formatMoney(product.compareAtPriceMinor)}</span> : null}
          {product.discountPercent > 0 ? <span className="price-off">Save {product.discountPercent}%</span> : null}
        </div>
        {product.variantCount > 0 ? (
          <span className="pcard-variants">
            {product.variantCount} option{product.variantCount === 1 ? "" : "s"} available
          </span>
        ) : null}
        {!compact ? (
          <div className="pcard-meta">
            {product.ratingCount > 0 ? (
              <span className="flex items-center gap-1">
                <Stars value={product.ratingAvg} /> <span>{product.ratingAvg.toFixed(1)}</span>
                <span className="muted">({product.ratingCount})</span>
              </span>
            ) : (
              <span>{product.categoryName}</span>
            )}
            {product.soldCount > 8 ? <span>{product.soldCount} sold</span> : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
