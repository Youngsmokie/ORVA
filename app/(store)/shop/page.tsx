import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCategories, getPublicVendors, listProducts } from "@/lib/server/catalog";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listWishlistIds } from "@/lib/server/account";
import { formatMoney } from "@/lib/shared";
import { ProductCard } from "@/components/store/ProductCard";
import { PriceFilter, ShopSearchBox, ShopSort } from "@/components/store/ShopControls";
import { IconClose } from "@/components/Icons";

export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> {
  const sp = await searchParams;
  const cat = typeof sp.category === "string" ? sp.category : undefined;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  return {
    title: q ? `Search: ${q}` : cat ? `${cat.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} — Shop` : "Shop All Products",
    description: "Shop curated Home & Living, Electronics, Gifts and Lifestyle products from trusted vendors on ORVA.",
  };
}

function one(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function buildQuery(base: Record<string, string | undefined>, patch: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : "";
}

const SORTS = ["popular", "newest", "price_asc", "price_desc", "rating", "discount"];

export default async function ShopPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = one(sp.q);
  const category = one(sp.category);
  const vendor = one(sp.vendor);
  const sortRaw = one(sp.sort);
  const sort = (SORTS.includes(sortRaw || "") ? sortRaw : "popular") as any;
  const min = one(sp.min);
  const max = one(sp.max);
  const sale = sp.sale === "1";
  const featured = sp.featured === "1";
  const inStock = sp.stock === "1";
  const seller = one(sp.seller) === "vendor" ? "vendor" : undefined;
  const ratingRaw = one(sp.rating);
  const rating = ratingRaw && /^[1-5]$/.test(ratingRaw) ? ratingRaw : undefined;
  const page = Math.max(1, Number(one(sp.page) || 1) || 1);
  const minMinor = min ? Math.round(Number(min) * 100) : undefined;
  const maxMinor = max ? Math.round(Number(max) * 100) : undefined;

  const db = await getDb();
  const [result, categories, vendors, customer] = await Promise.all([
    listProducts(db, {
      q,
      category,
      vendorSlug: vendor,
      minMinor: Number.isFinite(minMinor) ? minMinor : undefined,
      maxMinor: Number.isFinite(maxMinor) ? maxMinor : undefined,
      sort,
      onSale: sale,
      featured,
      inStock,
      vendorOnly: seller === "vendor",
      minRating: rating ? Number(rating) : undefined,
      page,
      limit: 12,
    }),
    getCategories(db),
    getPublicVendors(db, 30),
    getCurrentCustomer(),
  ]);
  const saved = customer ? new Set(await listWishlistIds(db, customer.id)) : new Set<string>();
  const activeCategory = categories.find((c) => c.slug === category);
  const activeVendor = vendors.find((v) => v.slug === vendor);

  const base: Record<string, string | undefined> = {
    q,
    category,
    vendor,
    sort: sort !== "popular" ? sort : undefined,
    min,
    max,
    sale: sale ? "1" : undefined,
    featured: featured ? "1" : undefined,
    stock: inStock ? "1" : undefined,
    seller,
    rating,
  };
  const hasFilters = Boolean(q || category || vendor || min || max || sale || featured || inStock || seller || rating);
  const maxPriceMinor = Math.max(50000, ...result.items.map((p) => p.priceMinor));
  const pageHref = (p: number) => `/shop${buildQuery({ ...base, page: undefined }, { page: p > 1 ? String(p) : undefined })}`;

  return (
    <>
      <section className="page-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hero-side-img" src="/images/hero-vase.jpg" alt="" />
        <div className="container" style={{ position: "relative" }}>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Shop</span>
            {activeCategory ? (
              <>
                <span>/</span> <span>{activeCategory.name}</span>
              </>
            ) : null}
          </nav>
          <h1 style={{ marginTop: 18 }}>Shop with Confidence.</h1>
          <p>Premium quality. Timeless style. Every piece reviewed before it reaches you.</p>
        </div>
      </section>

      <div className="container">
        <div className="shop-layout">
          <aside className="filter-card" aria-label="Product filters">
            <h4>Search</h4>
            <ShopSearchBox params={Object.fromEntries(Object.entries(base).filter(([, v]) => v) as [string, string][])} q={q} />

            <h4>Categories</h4>
            <div className="filter-list">
              <Link href={`/shop${buildQuery(base, { category: undefined, page: undefined })}`} className={!category ? "active" : ""}>
                <span>All products</span>
                <span>{result.total && !category ? result.total : ""}</span>
              </Link>
              {categories.map((c) => (
                <Link key={c.id} href={`/shop${buildQuery(base, { category: c.slug, page: undefined })}`} className={category === c.slug ? "active" : ""}>
                  <span>{c.name}</span>
                  <span style={{ opacity: 0.6 }}>{c.productCount}</span>
                </Link>
              ))}
            </div>

            <h4>Price (GH₵)</h4>
            <PriceFilter params={Object.fromEntries(Object.entries(base).filter(([, v]) => v) as [string, string][])} min={min} max={max} maxPriceMinor={maxPriceMinor} />

            <h4>Collections</h4>
            <div className="filter-list">
              <Link href={`/shop${buildQuery(base, { sale: sale ? undefined : "1", featured: undefined, page: undefined })}`} className={sale ? "active" : ""}>
                On sale
              </Link>
              <Link href={`/shop${buildQuery(base, { featured: featured ? undefined : "1", sale: undefined, page: undefined })}`} className={featured ? "active" : ""}>
                Featured pieces
              </Link>
            </div>

            <h4>Availability</h4>
            <div className="filter-list">
              <Link href={`/shop${buildQuery(base, { stock: undefined, page: undefined })}`} className={!inStock ? "active" : ""}>
                All items
              </Link>
              <Link href={`/shop${buildQuery(base, { stock: "1", page: undefined })}`} className={inStock ? "active" : ""}>
                In stock only
              </Link>
            </div>

            <h4>Customer rating</h4>
            <div className="filter-list">
              {[
                ["4", "4★ & up"],
                ["3", "3★ & up"],
                ["2", "2★ & up"],
              ].map(([val, label]) => (
                <Link key={val} href={`/shop${buildQuery(base, { rating: rating === val ? undefined : val, page: undefined })}`} className={rating === val ? "active" : ""}>
                  {label}
                </Link>
              ))}
            </div>

            <h4>Seller</h4>
            <div className="filter-list">
              <Link href={`/shop${buildQuery(base, { seller: undefined, vendor: undefined, page: undefined })}`} className={!seller && !vendor ? "active" : ""}>
                All sellers
              </Link>
              <Link href={`/shop${buildQuery(base, { seller: seller ? undefined : "vendor", vendor: undefined, page: undefined })}`} className={seller === "vendor" ? "active" : ""}>
                Independent vendors
              </Link>
            </div>

            {vendors.length > 0 ? (
              <>
                <h4>Vendors</h4>
                <div className="filter-list">
                  <Link href={`/shop${buildQuery(base, { vendor: undefined, page: undefined })}`} className={!vendor ? "active" : ""}>
                    All sellers
                  </Link>
                  {vendors.slice(0, 8).map((v) => (
                    <Link key={v.id} href={`/shop${buildQuery(base, { vendor: v.slug, page: undefined })}`} className={vendor === v.slug ? "active" : ""}>
                      <span>{v.name}</span>
                      <span style={{ opacity: 0.6 }}>{v.productCount}</span>
                    </Link>
                  ))}
                </div>
              </>
            ) : null}

            {hasFilters ? (
              <Link href="/shop" className="btn btn-ghost btn-sm btn-block mt-3">
                Clear all filters
              </Link>
            ) : null}
          </aside>

          <div>
            <div className="shop-toolbar">
              <div>
                <h2 style={{ fontSize: "1.9rem", fontWeight: 500 }}>{activeCategory ? activeCategory.name : activeVendor ? activeVendor.name : q ? `Results for “${q}”` : featured ? "Featured Pieces" : sale ? "On Sale" : "All Products"}</h2>
                <p className="muted small" style={{ margin: "4px 0 0" }}>
                  {result.total} product{result.total === 1 ? "" : "s"}
                  {activeCategory?.description ? ` · ${activeCategory.description}` : ""}
                </p>
              </div>
              <ShopSort params={Object.fromEntries(Object.entries(base).filter(([, v]) => v) as [string, string][])} sort={sort} />
            </div>

            {hasFilters ? (
              <div className="chips mb-2" aria-label="Active filters">
                {q ? (
                  <Link href={`/shop${buildQuery(base, { q: undefined, page: undefined })}`} className="chip">
                    “{q}” <IconClose size={13} />
                  </Link>
                ) : null}
                {activeCategory ? (
                  <Link href={`/shop${buildQuery(base, { category: undefined, page: undefined })}`} className="chip">
                    {activeCategory.name} <IconClose size={13} />
                  </Link>
                ) : null}
                {activeVendor ? (
                  <Link href={`/shop${buildQuery(base, { vendor: undefined, page: undefined })}`} className="chip">
                    {activeVendor.name} <IconClose size={13} />
                  </Link>
                ) : null}
                {sale ? (
                  <Link href={`/shop${buildQuery(base, { sale: undefined, page: undefined })}`} className="chip">
                    On sale <IconClose size={13} />
                  </Link>
                ) : null}
                {featured ? (
                  <Link href={`/shop${buildQuery(base, { featured: undefined, page: undefined })}`} className="chip">
                    Featured <IconClose size={13} />
                  </Link>
                ) : null}
                {min || max ? (
                  <Link href={`/shop${buildQuery(base, { min: undefined, max: undefined, page: undefined })}`} className="chip">
                    {min ? `From ${formatMoney(Number(min) * 100)}` : ""}
                    {min && max ? " – " : ""}
                    {max ? `Up to ${formatMoney(Number(max) * 100)}` : ""} <IconClose size={13} />
                  </Link>
                ) : null}
                {inStock ? (
                  <Link href={`/shop${buildQuery(base, { stock: undefined, page: undefined })}`} className="chip">
                    In stock <IconClose size={13} />
                  </Link>
                ) : null}
                {rating ? (
                  <Link href={`/shop${buildQuery(base, { rating: undefined, page: undefined })}`} className="chip">
                    {rating}★ &amp; up <IconClose size={13} />
                  </Link>
                ) : null}
                {seller === "vendor" ? (
                  <Link href={`/shop${buildQuery(base, { seller: undefined, page: undefined })}`} className="chip">
                    Independent vendors <IconClose size={13} />
                  </Link>
                ) : null}
              </div>
            ) : null}

            {result.items.length === 0 ? (
              <div className="empty-state">
                <h3>No products match your search</h3>
                <p>Try removing a filter or searching for something else — new pieces are added regularly.</p>
                <Link href="/shop" className="btn btn-outline btn-sm">
                  Browse everything
                </Link>
              </div>
            ) : (
              <div className="product-grid">
                {result.items.map((p) => (
                  <ProductCard key={p.id} product={p} saved={saved.has(p.id)} />
                ))}
              </div>
            )}

            {result.pages > 1 ? (
              <nav className="pagination" aria-label="Pagination">
                {page > 1 ? (
                  <Link href={pageHref(page - 1)} aria-label="Previous page">
                    ←
                  </Link>
                ) : (
                  <span className="disabled">←</span>
                )}
                {Array.from({ length: result.pages }, (_, i) => i + 1)
                  .filter((n) => n === 1 || n === result.pages || Math.abs(n - page) <= 1)
                  .map((n, idx, arr) => (
                    <span key={n} className="flex items-center gap-2">
                      {idx > 0 && arr[idx - 1] !== n - 1 ? <span style={{ border: 0, minWidth: 10 }}>…</span> : null}
                      {n === page ? (
                        <span className="current" aria-current="page">
                          {n}
                        </span>
                      ) : (
                        <Link href={pageHref(n)}>{n}</Link>
                      )}
                    </span>
                  ))}
                {page < result.pages ? (
                  <Link href={pageHref(page + 1)} aria-label="Next page">
                    →
                  </Link>
                ) : (
                  <span className="disabled">→</span>
                )}
              </nav>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
