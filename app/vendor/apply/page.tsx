import { Suspense } from "react";
import type { Metadata } from "next";
import { VendorPublicShell } from "@/components/vendor/VendorPublicShell";
import { VendorApplyForm } from "@/components/vendor/VendorAuthForms";

export const metadata: Metadata = {
  title: "Apply to Sell on ORVA",
  description: "Apply to become an independent vendor on ORVA. Free to apply, reviewed by our partnerships team, with a dedicated dashboard and Paystack split payouts.",
};

export default function VendorApplyPage() {
  return (
    <VendorPublicShell>
      <section className="page-hero" style={{ paddingBottom: 66 }}>
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <a href="/">Home</a> <span>/</span> <a href="/vendor">Sell on ORVA</a> <span>/</span> <span>Apply</span>
          </nav>
          <h1 style={{ marginTop: 16 }}>Apply to Sell on ORVA.</h1>
          <p>Tell us about your business. Applications take a few minutes; our partnerships team reviews every store before it goes live.</p>
        </div>
      </section>
      <div className="container" style={{ maxWidth: 880, marginTop: -34, position: "relative", paddingBottom: 56 }}>
        <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading application…</div>}>
          <VendorApplyForm />
        </Suspense>
      </div>
    </VendorPublicShell>
  );
}
