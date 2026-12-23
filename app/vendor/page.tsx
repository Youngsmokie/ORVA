import Link from "next/link";
import type { Metadata } from "next";
import { getCurrentVendor } from "@/lib/server/auth";
import { BUSINESS_CATEGORIES } from "@/lib/shared";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sell on ORVA — Vendor Marketplace",
  description: "Join the ORVA marketplace as an independent vendor. Get a dedicated dashboard for products, orders, reviews and Paystack split payouts.",
};

const STEPS = [
  { n: "01", t: "Apply in minutes", d: "Tell us about your business, what you sell and where you're based. Share your settlement bank details so payouts can be set up once approved." },
  { n: "02", t: "We review your store", d: "The ORVA partnerships team reviews your application. We may ask for a few more details or supporting documents before approving your storefront." },
  { n: "03", t: "List your products", d: "Add products with images, prices, variants and stock. Each new listing is reviewed by ORVA before it goes live to shoppers." },
  { n: "04", t: "Fulfil & get paid", d: "When an order is paid, it appears in your dashboard with the customer's delivery details. Update stock, dispatch with tracking, and your share is settled through Paystack." },
];

export default async function VendorLandingPage() {
  const vendor = await getCurrentVendor();
  return (
    <>
      <header className="site-header solid" style={{ position: "static" }}>
        <div className="container header-main">
          <Link href="/" className="logo">
            ORVA<span>.</span>
          </Link>
          <nav className="header-actions" aria-label="Vendor account">
            {vendor ? (
              <Link href="/vendor/dashboard" className="btn btn-sm">
                Vendor dashboard
              </Link>
            ) : (
              <>
                <Link href="/vendor/login" className="btn btn-ghost btn-sm">
                  Vendor sign in
                </Link>
                <Link href="/vendor/apply" className="btn btn-sm">
                  Apply to sell
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <section className="hero vendor-hero">
        <div className="hero-inner container">
          <div className="hero-copy">
            <span className="eyebrow on-dark">Sell on ORVA</span>
            <h1>
              Your brand,
              <br />
              <em>more to discover.</em>
            </h1>
            <p className="hero-sub">Join a curated marketplace of trusted independent vendors. We handle the storefront, secure payments and support — you focus on the products you love.</p>
            <div className="hero-cta">
              <Link href="/vendor/apply" className="btn btn-light btn-lg">
                Apply to become a vendor <span className="arrow">→</span>
              </Link>
              <Link href="/vendor/login" className="btn btn-outline-light btn-lg">
                I already sell on ORVA
              </Link>
            </div>
          </div>
          <div className="hero-visual">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/cat-lifestyle.svg" alt="Curated lifestyle products" fetchPriority="high" />
          </div>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          <div className="section-head centered">
            <span className="eyebrow">Why ORVA</span>
            <h2>Everything you need to sell, in one dashboard.</h2>
            <p>No storefront to build, no payment gateway to integrate. Just a thoughtful marketplace and the tools to run your shop.</p>
          </div>
          <div className="grid-3">
            {[
              { t: "Dedicated vendor dashboard", d: "Manage listings, stock, orders, reviews, earnings and your store profile in one place." },
              { t: "Secure split payments", d: "Customer payments are processed by Paystack with dynamic splits — your share goes to your verified settlement account, ORVA's commission is handled automatically." },
              { t: "Reviewed listings build trust", d: "Every ORVA listing is approved before it goes live. That trust helps shoppers buy with confidence." },
              { t: "One bag, many vendors", d: "Shoppers can buy from you and other vendors in a single order, driving more discovery for your store." },
              { t: "Real order fulfilment tools", d: "See the items you need to fulfil, update status to processing, shipped (with courier and tracking) or delivered." },
              { t: "Transparent earnings", d: "Every order shows the gross sale, commission and your earnings. Your commission rate is visible in your dashboard." },
            ].map((c) => (
              <div key={c.t} className="panel card-pad">
                <h3 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, marginTop: 0 }}>
                  {c.t}
                </h3>
                <p className="muted small" style={{ marginBottom: 0 }}>
                  {c.d}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section paper">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">How it works</span>
              <h2 style={{ marginTop: 10 }}>From application to first sale.</h2>
            </div>
          </div>
          <div className="grid-4">
            {STEPS.map((s) => (
              <div key={s.n}>
                <span className="serif" style={{ fontSize: "2.4rem", color: "var(--gold)", display: "block", lineHeight: 1 }}>
                  {s.n}
                </span>
                <h3 className="serif" style={{ fontSize: "1.4rem", fontWeight: 500, margin: "10px 0 6px" }}>
                  {s.t}
                </h3>
                <p className="muted small">{s.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="values-band">
        <div className="container">
          <div className="values-title">What we look for</div>
          <div className="values-grid">
            {BUSINESS_CATEGORIES.slice(0, 4).map((c) => (
              <div key={c} className="value-item">
                <strong>{c}</strong>
                <span>and other considered, quality products for everyday living.</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          <div className="promo-band">
            <div>
              <span className="eyebrow on-dark">Ready when you are</span>
              <h2 style={{ marginTop: 14 }}>
                Apply today,
                <br />
                reach ORVA shoppers.
              </h2>
              <p>Applications are free. Once approved, you&apos;ll get a vendor dashboard and every sale is protected by Paystack&apos;s secure payments.</p>
              <div className="mt-3">
                <Link href="/vendor/apply" className="btn btn-light">
                  Start your application <span className="arrow">→</span>
                </Link>
              </div>
            </div>
            <div style={{ textAlign: "center" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/cat-home.svg" alt="" style={{ width: "100%", maxWidth: 290, margin: "0 auto", borderRadius: 18 }} />
            </div>
          </div>
        </div>
      </section>

      <footer className="site-footer" style={{ paddingTop: 40 }}>
        <div className="container" style={{ paddingBottom: 30 }}>
          <div className="footer-bottom" style={{ borderTop: 0, paddingTop: 0 }}>
            <span>© {new Date().getFullYear()} ORVA. All rights reserved.</span>
            <span className="flex gap-3 wrap">
              <Link href="/">Shop</Link>
              <Link href="/about">About</Link>
              <Link href="/policies/terms">Terms</Link>
              <Link href="/policies/privacy">Privacy</Link>
              <Link href="/contact">Contact</Link>
            </span>
          </div>
        </div>
      </footer>
    </>
  );
}
