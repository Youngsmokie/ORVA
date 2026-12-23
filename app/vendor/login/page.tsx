import { Suspense } from "react";
import type { Metadata } from "next";
import { VendorPublicShell } from "@/components/vendor/VendorPublicShell";
import { VendorLoginForm } from "@/components/vendor/VendorAuthForms";

export const metadata: Metadata = {
  title: "Vendor Sign In",
  description: "Sign in to your ORVA vendor dashboard to manage products, orders, reviews and earnings.",
};

export default function VendorLoginPage() {
  return (
    <VendorPublicShell>
      <div className="auth-page" style={{ background: "var(--cream)" }}>
        <div className="auth-card">
          <span className="eyebrow">Vendor portal</span>
          <h1 className="serif" style={{ marginTop: 10 }}>
            Welcome back.
          </h1>
          <p className="muted small">Sign in to manage your store, products, orders and payouts.</p>
          <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
            <VendorLoginForm />
          </Suspense>
        </div>
      </div>
    </VendorPublicShell>
  );
}
