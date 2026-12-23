import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { LoginForm } from "@/components/store/AuthForms";
import { googleAuthConfigured } from "@/lib/server/supabase-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your ORVA account to track orders, save favourites and check out faster.",
};

export default function LoginPage() {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-badge">ORVA<span>.</span></div>
        <h1 className="serif">Welcome back.</h1>
        <p className="muted small">Sign in to track orders, save favourites and check out faster.</p>
        <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
          <LoginForm googleEnabled={googleAuthConfigured()} />
        </Suspense>
      </div>
    </div>
  );
}
