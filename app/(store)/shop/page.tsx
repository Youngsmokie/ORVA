import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCategories, getPublicVendors, listProducts } from "@/lib/server/catalog";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listWishlistIds } from "@/lib/server/account";
import { ProductCard } from "@/components/store/ProductCard";
import { ShopDiscovery } from "@/components/store/ShopControls";
import { IconSearch } from "@/components/Icons";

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
  const cleanParams = Object.fromEntries(Object.entries(base).filter(([, v]) => v) as [string, string][]);
  const maxPriceMinor = Math.max(50000, ...result.items.map((p) => p.priceMinor));
  const pageHref = (p: number) => `/shop${buildQuery({ ...base, page: undefined }, { page: p > 1 ? String(p) : undefined })}`;

  return (
    <>
      <ShopDiscovery
        params={cleanParams}
        q={q}
        min={min}
        max={max}
        maxPriceMinor={maxPriceMinor}
        resultCount={result.total}
        categories={categories}
        vendors={vendors}
      />

      <main className="container shop-listing" id="shop-results">
        {result.items.length === 0 ? (
          <div className="empty-state shop-empty">
            <span className="shop-empty-icon" aria-hidden="true">
              <IconSearch size={26} />
            </span>
            <h3>No products match your search</h3>
            <p>Try removing a filter or searching for something else — new pieces are added regularly.</p>
            <div className="shop-empty-actions">
              <Link href="/shop" className="btn btn-sm">
                Reset filters
              </Link>
              <Link href="/" className="btn btn-outline btn-sm">
                Back to home
              </Link>
            </div>
          </div>
        ) : (
          <div className="product-grid shop-product-grid">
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
      </main>
    </>
  );
}
