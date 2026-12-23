import { Suspense } from "react";
import type { Metadata } from "next";
import { MockPayment } from "@/components/store/MockPayment";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mock Payment",
  robots: { index: false, follow: false },
};

export default function MockPaymentPage() {
  return (
    <div className="container section">
      <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading checkout…</div>}>
        <MockPayment />
      </Suspense>
    </div>
  );
}
