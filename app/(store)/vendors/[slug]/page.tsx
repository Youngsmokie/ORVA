import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getVendorStorefront } from "@/lib/server/catalog";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listWishlistIds } from "@/lib/server/account";
import { ProductCard } from "@/components/store/ProductCard";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const db = await getDb();
  const data = await getVendorStorefront(db, slug);
  if (!data) return { title: "Vendor not found" };
  return {
    title: data.vendor.name,
    description: (data.vendor.description || `Shop ${data.vendor.name} on ORVA.`).slice(0, 160),
  };
}

export default async function VendorStorefrontPage({ params }: { params: Params }) {
  const { slug } = await params;
  const db = await getDb();
  const [data, customer] = await Promise.all([getVendorStorefront(db, slug), getCurrentCustomer()]);
  if (!data) notFound();
  const { vendor, products } = data;
  const savedIds = customer ? new Set(await listWishlistIds(db, customer.id)) : new Set<string>();
  const since = new Date(vendor.memberSince).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  return (
    <>
      <section className="page-hero">
        {vendor.coverImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="hero-side-img" src={vendor.coverImage} alt="" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="hero-side-img" src="/images/hero-vase.jpg" alt="" />
        )}
        <div className="container" style={{ position: "relative" }}>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span>
            <Link href="/vendors">Vendors</Link> <span>/</span>
            <span>{vendor.name}</span>
          </nav>
          <div className="flex items-center gap-3 wrap" style={{ marginTop: 22 }}>
            <span className="vendor-avatar" style={{ width: 86, height: 86, background: "var(--cream)", color: "var(--navy)", fontSize: "2.2rem" }}>
              {vendor.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={vendor.logoUrl} alt={`${vendor.name} logo`} />
              ) : (
                vendor.name.slice(0, 1)
              )}
            </span>
            <div style={{ maxWidth: 640 }}>
              {vendor.category ? <span className="eyebrow on-dark">{vendor.category}</span> : null}
              <h1 style={{ marginTop: 8 }}>{vendor.name}</h1>
              <p style={{ marginTop: 8 }}>
                {vendor.description || `A trusted independent vendor on ORVA.`}
              </p>
              <p className="tiny" style={{ color: "rgba(243,238,230,.6)", marginTop: 10, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                {vendor.location || "Ghana"} · {vendor.productCount} product{vendor.productCount === 1 ? "" : "s"} · On ORVA since {since}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Storefront</span>
              <h2 style={{ marginTop: 10 }}>Shop {vendor.name}</h2>
            </div>
            <Link href="/vendors" className="btn btn-outline btn-sm">
              All vendors <span className="arrow">→</span>
            </Link>
          </div>
          {products.length === 0 ? (
            <div className="empty-state">
              <h3>No products live yet</h3>
              <p>This vendor is preparing their collection. Check back soon.</p>
              <Link href="/shop" className="btn btn-outline btn-sm">
                Browse the marketplace
              </Link>
            </div>
          ) : (
            <div className="product-grid">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} saved={savedIds.has(p.id)} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
