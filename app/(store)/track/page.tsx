import Link from "next/link";
import type { Metadata } from "next";
import { TrackClient } from "@/components/store/TrackClient";

export const metadata: Metadata = {
  title: "Track Your Order",
  description: "Track an ORVA order using your order number and the email address used at checkout.",
};

export default function TrackPage() {
  return (
    <>
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Track order</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>Track Your Order.</h1>
          <p>Enter your order number and the email address you used at checkout to see live status and delivery updates.</p>
        </div>
      </section>
      <div className="container section">
        <TrackClient />
      </div>
    </>
  );
}
