import { Suspense } from "react";
import type { Metadata } from "next";
import { getCurrentVendor } from "@/lib/server/auth";
import { VendorPublicShell } from "@/components/vendor/VendorPublicShell";
import { VendorVerifyClient } from "@/components/vendor/VendorAuthForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify Vendor Email", robots: { index: false, follow: false } };

export default async function VendorVerifyPage() {
  const vendor = await getCurrentVendor();
  return (
    <VendorPublicShell>
      <div className="auth-page" style={{ background: "var(--cream)" }}>
        <div className="auth-card">
          <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
            <VendorVerifyClient signedIn={Boolean(vendor)} />
          </Suspense>
        </div>
      </div>
    </VendorPublicShell>
  );
}
