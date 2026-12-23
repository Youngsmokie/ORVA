import { Suspense } from "react";
import type { Metadata } from "next";
import { VendorPublicShell } from "@/components/vendor/VendorPublicShell";
import { VendorResetForm } from "@/components/vendor/VendorAuthForms";

export const metadata: Metadata = { title: "Reset Vendor Password", robots: { index: false, follow: false } };

export default function VendorResetPage() {
  return (
    <VendorPublicShell>
      <div className="auth-page" style={{ background: "var(--cream)" }}>
        <div className="auth-card">
          <span className="eyebrow">Vendor portal</span>
          <h1 className="serif" style={{ marginTop: 10 }}>
            Choose a new password.
          </h1>
          <p className="muted small">Your reset link works once and expires after 30 minutes.</p>
          <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
            <VendorResetForm />
          </Suspense>
        </div>
      </div>
    </VendorPublicShell>
  );
}
