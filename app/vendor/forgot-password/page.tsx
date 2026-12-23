import { Suspense } from "react";
import type { Metadata } from "next";
import { VendorPublicShell } from "@/components/vendor/VendorPublicShell";
import { VendorForgotForm } from "@/components/vendor/VendorAuthForms";

export const metadata: Metadata = { title: "Vendor Forgot Password", robots: { index: false, follow: false } };

export default function VendorForgotPage() {
  return (
    <VendorPublicShell>
      <div className="auth-page" style={{ background: "var(--cream)" }}>
        <div className="auth-card">
          <span className="eyebrow">Vendor portal</span>
          <h1 className="serif" style={{ marginTop: 10 }}>
            Forgot your password?
          </h1>
          <p className="muted small">Enter your business email and we&apos;ll send a reset link.</p>
          <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
            <VendorForgotForm />
          </Suspense>
        </div>
      </div>
    </VendorPublicShell>
  );
}
