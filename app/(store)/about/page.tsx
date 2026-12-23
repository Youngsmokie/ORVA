import Link from "next/link";
import type { Metadata } from "next";
import { ContactForm } from "@/components/store/ContactForm";
import { PlaceholderNote } from "@/components/store/ContentBits";

export const metadata: Metadata = {
  title: "About ORVA",
  description: "More than a store. ORVA is a curated multi-vendor marketplace bringing together trusted independent vendors and own-label essentials for everyday living.",
};

export default function AboutPage() {
  return (
    <>
      <section className="page-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="hero-side-img" src="/images/hero-vase.jpg" alt="" />
        <div className="container" style={{ position: "relative" }}>
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>About</span>
          </nav>
          <span className="eyebrow on-dark" style={{ marginTop: 26 }}>
            About ORVA
          </span>
          <h1 style={{ marginTop: 14 }}>More than a Store.</h1>
          <p>Welcome to ORVA. One considered destination for the pieces that make everyday life feel special.</p>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          <div className="grid-2-1" style={{ gap: 48, alignItems: "start" }}>
            <div className="prose">
              <span className="eyebrow">Our Story</span>
              <h2 className="serif" style={{ fontSize: "2.6rem", fontWeight: 500, marginTop: 14 }}>
                Welcome to ORVA.
              </h2>
              <p>
                ORVA began with a simple idea: that discovering something beautiful shouldn&apos;t mean scrolling through endless listings or compromising on trust. We bring together a careful edit of Home &amp; Living, Electronics, Gifts and Lifestyle pieces — from our own label and from independent vendors we&apos;ve personally reviewed.
              </p>
              <p>
                Every product is approved before it goes live. Every vendor is vetted before they can sell. Every payment runs through Paystack&apos;s secure checkout, and orders are only marked paid after payment is verified on our server. The result is a marketplace that feels less like a bazaar and more like a trusted friend&apos;s recommendation.
              </p>
              <h3>What we stand for</h3>
              <p>
                Quality always. Trusted partners. Unmatched convenience. A better lifestyle — not more things, but the right ones, chosen with care and delivered without hassle.
              </p>
              <h3>Built for the whole marketplace</h3>
              <p>
                ORVA is more than a shopfront. Vendors get their own dashboard with listings, orders, reviews and transparent split payouts via Paystack subaccounts. Our support team has a complete view of orders, payments and refunds, with a built-in support inbox that picks up where our AI assistant leaves off.
              </p>
            </div>
            <aside className="values-col">
              <div className="values-card">
                <h3>Our Values</h3>
                <ul>
                  <li>
                    <strong>Quality Always</strong>
                    <span>We curate, review and approve every product before it reaches you.</span>
                  </li>
                  <li>
                    <strong>Trusted Partners</strong>
                    <span>Independent vendors are vetted and accountable, with clear customer reviews.</span>
                  </li>
                  <li>
                    <strong>Unmatched Convenience</strong>
                    <span>One bag across multiple vendors, one secure checkout, reliable delivery.</span>
                  </li>
                  <li>
                    <strong>A Better Lifestyle</strong>
                    <span>Thoughtful pieces that elevate the everyday — and real support when you need it.</span>
                  </li>
                </ul>
              </div>
              <div className="panel card-pad mt-3">
                <span className="eyebrow no-line">Selling on ORVA?</span>
                <p className="small muted">Have products you believe in? Join as an independent vendor and grow with ORVA.</p>
                <Link href="/vendor/apply" className="btn btn-sm">
                  Apply to become a vendor <span className="arrow">→</span>
                </Link>
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section className="values-band" aria-label="Our values">
        <div className="container">
          <div className="values-title">Our Values</div>
          <div className="values-grid">
            <div className="value-item">
              <strong>Quality Always</strong>
              <span>Every product reviewed and approved before publishing.</span>
            </div>
            <div className="value-item">
              <strong>Trusted Partners</strong>
              <span>Approved independent vendors and ORVA own-label pieces.</span>
            </div>
            <div className="value-item">
              <strong>Unmatched Convenience</strong>
              <span>Multi-vendor bag, one secure Paystack payment, clear tracking.</span>
            </div>
            <div className="value-item">
              <strong>A Better Lifestyle</strong>
              <span>Considered essentials, real reviews and responsive support.</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section paper">
        <div className="container">
          <div className="section-head centered">
            <span className="eyebrow">Get in touch</span>
            <h2>We&apos;d love to hear from you.</h2>
            <p>Questions about an order, a product, or partnering with ORVA? Send a message and our team will reply.</p>
          </div>
          <div style={{ maxWidth: 760, margin: "0 auto" }}>
            <ContactForm />
          </div>
        </div>
      </section>
      <PlaceholderNote />
    </>
  );
}
