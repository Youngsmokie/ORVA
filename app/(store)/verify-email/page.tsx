import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentCustomer } from "@/lib/server/auth";
import { VerifyEmailClient } from "@/components/store/AuthForms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify Email",
  robots: { index: false, follow: false },
};

export default async function VerifyEmailPage() {
  const customer = await getCurrentCustomer();
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand-badge">ORVA<span>.</span></div>
        <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
          <VerifyEmailClient signedIn={Boolean(customer)} />
        </Suspense>
      </div>
    </div>
  );
}
