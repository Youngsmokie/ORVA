import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getProductBySlug } from "@/lib/server/catalog";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listWishlistIds, canReviewProduct } from "@/lib/server/account";
import { getPublicSettings } from "@/lib/server/settings";
import { ProductCard } from "@/components/store/ProductCard";
import { ProductDetailClient } from "@/components/store/ProductDetailClient";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const db = await getDb();
  const product = await getProductBySlug(db, slug);
  if (!product) return { title: "Product not found" };
  const desc = (product.shortDescription || product.description || "").replace(/\s+/g, " ").slice(0, 160);
  return {
    title: product.name,
    description: desc || `Shop ${product.name} on ORVA.`,
    openGraph: {
      title: product.name,
      description: desc,
      images: product.imageUrl ? [product.imageUrl] : undefined,
      type: "website",
    },
  };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const db = await getDb();
  const [product, customer, settings] = await Promise.all([getProductBySlug(db, slug), getCurrentCustomer(), getPublicSettings(db)]);
  if (!product) notFound();
  const savedIds = customer ? new Set(await listWishlistIds(db, customer.id)) : new Set<string>();
  const returnDays = settings.commerce.returnWindowDays || 0;
  const reviewCheck = customer ? await canReviewProduct(db, customer.id, product.id) : null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.shortDescription || product.description || undefined,
    image: product.images.map((i) => i.url),
    sku: product.sku || product.id,
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: "GHS",
      price: (product.priceMinor / 100).toFixed(2),
      availability: product.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(product.ratingCount > 0
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.ratingAvg, reviewCount: product.ratingCount } }
      : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="container" style={{ paddingTop: 26 }}>
        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link> <span>/</span>
          <Link href="/shop">Shop</Link> <span>/</span>
          <Link href={`/shop?category=${product.categorySlug}`}>{product.categoryName}</Link> <span>/</span>
          <span>{product.name}</span>
        </nav>
      </div>

      <section className="container" style={{ paddingTop: 22, paddingBottom: 20 }}>
        <ProductDetailClient
          product={product}
          saved={savedIds.has(product.id)}
          signedIn={Boolean(customer)}
          review={reviewCheck ? { canReview: reviewCheck.canReview, alreadyReviewed: /already reviewed/i.test(String(reviewCheck.reason || "")), reason: reviewCheck.reason || null } : null}
          delivery={{
            estimate: settings.commerce.deliveryEstimate || "",
            returnDays,
            pickupEnabled: Boolean(settings.commerce.pickupEnabled),
            deliveryNote: settings.commerce.standardDeliveryNote || "",
            deliveryFeeMinor: Number(settings.commerce.deliveryFeeMinor || 0),
            freeDeliveryThresholdMinor: Number(settings.commerce.freeDeliveryThresholdMinor || 0),
            regionSurcharges: settings.commerce.regionDeliverySurcharges,
          }}
        />
        {returnDays > 0 ? (
          <p className="muted tiny mt-2">
            Eligible items can be returned within {returnDays} day{returnDays === 1 ? "" : "s"} subject to our{" "}
            <Link href="/policies/returns" style={{ textDecoration: "underline" }}>
              Returns &amp; Refunds Policy
            </Link>
            .
          </p>
        ) : null}
      </section>

      {product.related.length > 0 ? (
        <section className="section paper" aria-labelledby="related-title">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="eyebrow">You may also like</span>
                <h2 id="related-title" style={{ marginTop: 10 }}>
                  More from {product.categoryName}
                </h2>
              </div>
              <Link href={`/shop?category=${product.categorySlug}`} className="btn btn-outline btn-sm">
                Explore category <span className="arrow">→</span>
              </Link>
            </div>
            <div className="product-grid">
              {product.related.map((p) => (
                <ProductCard key={p.id} product={p} saved={savedIds.has(p.id)} />
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
