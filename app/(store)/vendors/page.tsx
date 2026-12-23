import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getPublicVendors } from "@/lib/server/catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Our Vendors",
  description: "Meet the trusted independent vendors and makers stocked on ORVA — curated Home & Living, Electronics, Gifts and Lifestyle businesses.",
};

export default async function VendorsPage() {
  const db = await getDb();
  const vendors = await getPublicVendors(db, 60);

  return (
    <>
      <section className="page-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hero-side-img" src="/images/hero-vase.jpg" alt="" />
        <div className="container" style={{ position: "relative" }}>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Vendors</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>Meet Our Vendors.</h1>
          <p>Independent businesses and makers we&apos;re proud to stock — each one reviewed and approved by ORVA.</p>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          {vendors.length === 0 ? (
            <div className="empty-state">
              <h3>No vendors are listed yet</h3>
              <p>Approved vendor storefronts will appear here as soon as they go live.</p>
              <Link href="/vendor/apply" className="btn btn-sm">
                Apply to sell on ORVA
              </Link>
            </div>
          ) : (
            <>
              <div className="section-head">
                <div>
                  <span className="eyebrow">The makers</span>
                  <h2 style={{ marginTop: 10 }}>{vendors.length} approved store{vendors.length === 1 ? "" : "s"}</h2>
                </div>
                <Link href="/vendor/apply" className="btn btn-outline btn-sm">
                  Become a vendor <span className="arrow">→</span>
                </Link>
              </div>
              <div className="vendor-grid">
                {vendors.map((v) => (
                  <Link key={v.id} href={`/vendors/${v.slug}`} className="vendor-card">
                    <span className="vendor-avatar">
                      {v.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={v.logoUrl} alt="" />
                      ) : (
                        v.name.slice(0, 1)
                      )}
                    </span>
                    <div className="grow">
                      <h3>{v.name}</h3>
                      <p>{v.description || `A trusted ORVA vendor based in ${v.location || "Ghana"}.`}</p>
                      <div className="flex items-center gap-2 wrap mt-1">
                        {v.category ? <span className="badge badge-gold">{v.category}</span> : null}
                        <span className="muted tiny">
                          {v.location || "Ghana"} · {v.productCount} product{v.productCount === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="promo-band">
            <div>
              <span className="eyebrow on-dark">Sell with ORVA</span>
              <h2 style={{ marginTop: 14 }}>
                Your brand,
                <br />
                our marketplace.
              </h2>
              <p>Apply in minutes. Get a dedicated vendor dashboard for listings, orders, reviews and earnings — with transparent Paystack split payouts.</p>
              <div className="mt-3">
                <Link href="/vendor/apply" className="btn btn-light">
                  Start your application <span className="arrow">→</span>
                </Link>
              </div>
            </div>
            <div style={{ textAlign: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/cat-lifestyle.svg" alt="" style={{ width: "100%", maxWidth: 280, margin: "0 auto", borderRadius: 18 }} />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
