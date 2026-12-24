import Link from "next/link";
import { getDb } from "@/lib/server/db";
import { getHomeData, getCategories } from "@/lib/server/catalog";
import { getPublicSettings } from "@/lib/server/settings";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listWishlistIds } from "@/lib/server/account";
import { formatMoney } from "@/lib/shared";
import { ProductCard } from "@/components/store/ProductCard";
import { IconBolt, IconDiamond, IconGift, IconHeart, IconShield, IconSpark, IconStore } from "@/components/Icons";

export const dynamic = "force-dynamic";

const CAT_IMAGES: Record<string, string> = { "home-living": "/images/cat-home.svg", electronics: "/images/cat-electronics.svg", gifts: "/images/cat-gifts.svg", lifestyle: "/images/cat-lifestyle.svg" };

export default async function HomePage() {
  const db = await getDb();
  const [data, settings, customer] = await Promise.all([getHomeData(db), getPublicSettings(db), getCurrentCustomer()]);
  const saved = customer ? new Set(await listWishlistIds(db, customer.id)) : new Set<string>();
  const site = settings.site;
  const featured = data.featured.length > 0 ? data.featured : data.recommended.slice(0, 8);
  const newArrivals = data.newArrivals.slice(0, 8);
  const bestSellers = data.bestSellers.filter((p) => !featured.some((f) => f.id === p.id)).slice(0, 4);
  const bestRow = bestSellers.length > 0 ? bestSellers : data.bestSellers.slice(0, 4);
  const categories = data.categories.length > 0 ? data.categories : await getCategories(db);
  const heroImage = "/images/hero-vase.jpg";
  const freeThreshold = settings.commerce.freeDeliveryThresholdMinor;

  return (
    <>
      {/* ------------------------------------------------------------- hero --- */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-inner container">
          <div className="hero-copy">
            <span className="eyebrow on-dark">{site.siteName || "ORVA"} — Everyday Essentials</span>
            <h1 id="hero-title">
              More to <em>Discover.</em>
            </h1>
            <p className="hero-sub">Premium quality. Unmatched convenience. All in one place.</p>
            <div className="hero-cta">
              <Link href="/shop" className="btn btn-light btn-lg">
                Shop Now <span className="arrow">→</span>
              </Link>
              <Link href="/vendors" className="btn btn-outline-light btn-lg">
                Our Vendors
              </Link>
            </div>
          </div>
          <div className="hero-visual">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={heroImage} alt="A sculptural navy ceramic vase holding green leaves, lit by warm window light" fetchPriority="high" />
          </div>
        </div>
        <div className="hero-scroll" aria-hidden="true">
          <span>Scroll</span>
          <span>↓</span>
        </div>
      </section>

      {/* ------------------------------------------------------- categories --- */}
      <section className="section cream" aria-labelledby="cats-title">
        <div className="container">
          <div className="section-head centered">
            <span className="eyebrow">Explore</span>
            <h2 id="cats-title">Shop by Category</h2>
            <p>Find your next favourite across our four curated collections.</p>
          </div>
          <div className="cat-grid">
            {categories.map((c) => (
              <Link key={c.id} href={`/shop?category=${c.slug}`} className="cat-tile">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.imageUrl || CAT_IMAGES[c.slug] || "/images/placeholder.svg"} alt="" />
                {c.productCount > 0 ? <span className="cat-tile-count">{c.productCount} item{c.productCount === 1 ? "" : "s"}</span> : null}
                <span className="cat-tile-name">{c.name}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------------------------- featured --- */}
      {featured.length > 0 ? (
        <section className="section paper" aria-labelledby="feat-title">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="eyebrow">Handpicked</span>
                <h2 id="feat-title" style={{ marginTop: 10 }}>Featured Pieces</h2>
              </div>
              <Link href="/shop?featured=1" className="btn btn-outline btn-sm">
                View all featured <span className="arrow">→</span>
              </Link>
            </div>
            <div className="product-grid">
              {featured.map((p) => (
                <ProductCard key={p.id} product={p} saved={saved.has(p.id)} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------ promo band --- */}
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="promo-band">
            <div>
              <span className="eyebrow on-dark">The ORVA Standard</span>
              <h2 style={{ marginTop: 14 }}>
                Everything you need,
                <br />
                nothing you don&apos;t.
              </h2>
              <p>
                ORVA brings together trusted independent vendors and our own curated essentials in one considered marketplace — with secure Paystack checkout, clear delivery and real support.
              </p>
              <div className="promo-stats">
                <div className="promo-stat">
                  <strong>{data.counts.products}</strong>
                  <span>Products curated</span>
                </div>
                <div className="promo-stat">
                  <strong>{data.counts.vendors}</strong>
                  <span>Vendors approved</span>
                </div>
                <div className="promo-stat">
                  <strong>{data.counts.categories}</strong>
                  <span>Collections</span>
                </div>
              </div>
              <div className="mt-3">
                <Link href="/shop" className="btn btn-light">
                  Browse the collection <span className="arrow">→</span>
                </Link>
              </div>
            </div>
            <div style={{ textAlign: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/products/dune-ceramic-donut-vase.jpg" alt="Cream ceramic donut vase lit by soft window light" style={{ width: "100%", maxWidth: 340, margin: "0 auto", borderRadius: 18, display: "block", objectFit: "cover", aspectRatio: "1 / 1" }} />
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------- new arrivals --- */}
      {newArrivals.length > 0 ? (
        <section className="section cream" aria-labelledby="new-title">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="eyebrow">Just In</span>
                <h2 id="new-title" style={{ marginTop: 10 }}>New Arrivals</h2>
              </div>
              <Link href="/shop?sort=newest" className="btn btn-outline btn-sm">
                See what&apos;s new <span className="arrow">→</span>
              </Link>
            </div>
            <div className="product-grid">
              {newArrivals.map((p) => (
                <ProductCard key={p.id} product={p} saved={saved.has(p.id)} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* -------------------------------------------------------- best sellers --- */}
      {bestRow.length > 0 ? (
        <section className="section paper" aria-labelledby="best-title">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="eyebrow">Loved by shoppers</span>
                <h2 id="best-title" style={{ marginTop: 10 }}>Best Sellers</h2>
              </div>
              <Link href="/shop?sort=popular" className="btn btn-outline btn-sm">
                Shop best sellers <span className="arrow">→</span>
              </Link>
            </div>
            <div className="product-grid">
              {bestRow.map((p) => (
                <ProductCard key={p.id} product={p} saved={saved.has(p.id)} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------------ values --- */}
      <section className="values-band" aria-label="Our promise">
        <div className="container">
          <div className="values-title">Our Values</div>
          <div className="values-grid">
            <div className="value-item">
              <IconDiamond />
              <strong>Quality Always</strong>
              <span>Every product is reviewed before it goes live.</span>
            </div>
            <div className="value-item">
              <IconShield />
              <strong>Trusted Partners</strong>
              <span>Vetted independent vendors and ORVA own-label pieces.</span>
            </div>
            <div className="value-item">
              <IconBolt />
              <strong>Unmatched Convenience</strong>
              <span>One bag, one secure payment, delivery to your door{freeThreshold > 0 ? ` — free over ${formatMoney(freeThreshold)}.` : "."}</span>
            </div>
            <div className="value-item">
              <IconHeart />
              <strong>A Better Lifestyle</strong>
              <span>Considered essentials chosen to elevate the everyday.</span>
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- vendors --- */}
      {data.vendors.length > 0 ? (
        <section className="section cream" aria-labelledby="vendors-title">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="eyebrow">The makers</span>
                <h2 id="vendors-title" style={{ marginTop: 10 }}>Meet Our Vendors</h2>
                <p>Independent businesses we&apos;re proud to stock.</p>
              </div>
              <Link href="/vendors" className="btn btn-outline btn-sm">
                All vendors <span className="arrow">→</span>
              </Link>
            </div>
            <div className="vendor-grid">
              {data.vendors.slice(0, 6).map((v: any) => (
                <Link key={v.id} href={`/vendors/${v.slug}`} className="vendor-card">
                  <span className="vendor-avatar">{v.logoUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={v.logoUrl} alt="" /> : v.name.slice(0, 1)}</span>
                  <div className="grow">
                    <h3>{v.name}</h3>
                    <p>{v.description || `${v.location || "Ghana"} · ${v.productCount} product${v.productCount === 1 ? "" : "s"}`}</p>
                  </div>
                </Link>
              ))}
            </div>
            <div className="vendor-card mt-3" style={{ background: "var(--navy)", color: "var(--cream)", borderColor: "transparent" }}>
              <span className="vendor-avatar" style={{ background: "var(--gold)", color: "var(--navy)" }}>
                <IconStore size={28} />
              </span>
              <div className="grow">
                <h3 style={{ color: "var(--cream)" }}>Have something special to sell?</h3>
                <p style={{ color: "rgba(243,238,230,.72)" }}>Join the ORVA marketplace. Apply in minutes and get a dedicated vendor dashboard.</p>
              </div>
              <Link href="/vendor/apply" className="btn btn-light btn-sm">
                Sell on ORVA <span className="arrow">→</span>
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------ testimonials --- */}
      {data.testimonials.length > 0 ? (
        <section className="section paper" aria-labelledby="reviews-title">
          <div className="container">
            <div className="section-head centered">
              <span className="eyebrow">Reviews</span>
              <h2 id="reviews-title">What Shoppers Say</h2>
            </div>
            <div className="quote-grid">
              {data.testimonials.slice(0, 3).map((t: any) => (
                <figure key={t.id} className="quote-card" style={{ margin: 0 }}>
                  <span className="stars" aria-label={`${t.rating} out of 5`}>
                    {Array.from({ length: Number(t.rating) || 5 }).map((_, i) => (
                      <IconSpark key={i} size={15} />
                    ))}
                  </span>
                  <blockquote>&ldquo;{t.body}&rdquo;</blockquote>
                  <figcaption>
                    <cite>
                      {t.customerName} — on {t.productName}
                    </cite>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* ------------------------------------------------------- offers rail --- */}
      {data.offers.length > 0 ? (
        <section className="section" style={{ paddingTop: 0 }} aria-labelledby="offers-title">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="eyebrow">Limited offers</span>
                <h2 id="offers-title" style={{ marginTop: 10 }}>On Sale Now</h2>
              </div>
              <Link href="/shop?sale=1" className="btn btn-outline btn-sm">
                All offers <span className="arrow">→</span>
              </Link>
            </div>
            <div className="product-grid">
              {data.offers.map((p) => (
                <ProductCard key={p.id} product={p} saved={saved.has(p.id)} />
              ))}
            </div>
            <div className="card card-pad mt-4" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 18, flexWrap: "wrap" }}>
              <div className="flex items-center gap-3">
                <span style={{ width: 46, height: 46, borderRadius: "50%", background: "var(--gold-soft)", display: "inline-flex", alignItems: "center", justifyContent: "center", color: "var(--navy)" }}>
                  <IconGift />
                </span>
                <div>
                  <strong className="serif" style={{ fontSize: "1.35rem", display: "block", lineHeight: 1.2 }}>Shopping for someone else?</strong>
                  <span className="muted small">Explore gifts under <Link href="/shop?category=gifts" style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>Gifts &amp; Stationery</Link>.</span>
                </div>
              </div>
              <Link href="/shop?category=gifts" className="btn btn-sm">
                Shop gifts <span className="arrow">→</span>
              </Link>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
