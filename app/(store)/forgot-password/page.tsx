import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ForgotForm } from "@/components/store/AuthForms";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: "Request a password reset link for your ORVA account.",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-badge">ORVA<span>.</span></div>
        <h1 className="serif">Forgot your password?</h1>
        <p className="muted small">No problem — we&apos;ll help you get back in.</p>
        <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
          <ForgotForm />
        </Suspense>
      </div>
    </div>
  );
}
