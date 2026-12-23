import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetForm } from "@/components/store/AuthForms";

export const metadata: Metadata = {
  title: "Choose a New Password",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-badge">ORVA<span>.</span></div>
        <h1 className="serif">Choose a new password.</h1>
        <p className="muted small">Pick something strong you haven&apos;t used before.</p>
        <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  );
}
