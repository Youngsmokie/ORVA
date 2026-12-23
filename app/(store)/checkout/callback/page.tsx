import { Suspense } from "react";
import type { Metadata } from "next";
import { PaymentCallback } from "@/components/store/PaymentCallback";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payment Verification",
  robots: { index: false, follow: false },
};

export default function CheckoutCallbackPage() {
  return (
    <div className="container section">
      <Suspense fallback={<div className="loading-block"><span className="spinner" /> Verifying your payment…</div>}>
        <PaymentCallback />
      </Suspense>
    </div>
  );
}
