import { Suspense } from "react";
import type { Metadata } from "next";
import { RegisterForm } from "@/components/store/AuthForms";
import { googleAuthConfigured } from "@/lib/server/supabase-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Create your ORVA account to shop curated Home & Living, Electronics, Gifts and Lifestyle pieces.",
};

export default function RegisterPage() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-badge">ORVA<span>.</span></div>
        <h1 className="serif">Join ORVA.</h1>
        <p className="muted small">More to discover — create an account for faster checkout, order tracking and wishlists.</p>
        <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
          <RegisterForm googleEnabled={googleAuthConfigured()} />
        </Suspense>
      </div>
    </div>
  );
}
