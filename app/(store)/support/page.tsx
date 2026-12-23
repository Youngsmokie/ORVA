import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getPublicSettings } from "@/lib/server/settings";
import { whatsappDisplay, whatsappHref } from "@/lib/shared";
import { ChatLauncher } from "@/components/store/ContactForm";
import { IconWhatsApp } from "@/components/Icons";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Help & Support",
  description: "Get help with orders, delivery, returns, payments and selling on ORVA — chat with our support assistant or contact our team.",
};

export default async function SupportPage() {
  const db = await getDb();
  const settings = await getPublicSettings(db);
  const site = settings.site;
  const commerce = settings.commerce;
  const supportEmail = site.supportEmail || site.contactEmail;
  const currency = (n: number) => `GH₵${(n / 100).toFixed(2)}`;

  const faqs = [
    {
      q: "How do I track my order?",
      a: "Use the Track order page with your order number and checkout email, or open the order from Account → My orders. Status updates and tracking details appear there as soon as they change.",
    },
    {
      q: "How much is delivery?",
      a: `Delivery is ${commerce.deliveryFeeMinor === 0 ? "free" : currency(commerce.deliveryFeeMinor)}${
        commerce.freeDeliveryThresholdMinor > 0 ? `, and free on orders of ${currency(commerce.freeDeliveryThresholdMinor)} or more` : ""
      }. ${commerce.deliveryEstimate ? `Typical delivery: ${commerce.deliveryEstimate}.` : ""}${commerce.pickupEnabled ? " Pickup is also available at checkout." : ""}`,
    },
    {
      q: "Which payment methods are accepted?",
      a: "Payments are processed securely by Paystack — card, mobile money and bank options depending on your region. ORVA never stores your card details. Orders are only marked paid once payment is verified on our server.",
    },
    {
      q: "Can I buy from several vendors in one order?",
      a: "Yes. Add products from multiple vendors to one bag and check out once. Each vendor fulfils their own items, and their payouts are split automatically through Paystack.",
    },
    {
      q: "What is your returns policy?",
      a: commerce.returnWindowDays > 0
        ? `Eligible items can be returned within ${commerce.returnWindowDays} days. See our Returns & Refunds Policy for full details.`
        : "See our Returns & Refunds Policy for eligibility and how to request a return.",
    },
    {
      q: "How do I become a vendor on ORVA?",
      a: "Apply at /vendor/apply with your business details. Applications are reviewed by the ORVA team. Once approved, you get a vendor dashboard to list products, manage orders and receive split payouts.",
    },
    {
      q: "My payment failed — what happens?",
      a: "If payment fails, your order is saved as Payment failed and no money is taken for that attempt. Open the order and choose Retry payment to start a fresh secure payment. Reserved stock is released if payment isn't completed in time.",
    },
    {
      q: "How long do I have to pay for an order?",
      a: "Unpaid orders reserve stock for a limited time (shown on the order page). After that the order expires and stock is released automatically. You can place a new order any time.",
    },
  ];

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Support</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>We&apos;re Here to Help.</h1>
          <p>Fast answers from our assistant, or a real person when you need one.</p>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          <div className="grid-3">
            <div className="panel card-pad">
              <span className="eyebrow no-line">01</span>
              <h2 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500 }}>
                Chat with our assistant
              </h2>
              <p className="muted small">Order, delivery, returns and payment questions answered instantly. Ask for a human any time and the conversation moves to our support team.</p>
              <ChatLauncher className="btn btn-sm" label="Open live chat →" />
            </div>
            <div className="panel card-pad">
              <span className="eyebrow no-line">02</span>
              <h2 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500 }}>
                Track an order
              </h2>
              <p className="muted small">See live payment, fulfilment and delivery status using your order number and checkout email.</p>
              <Link href="/track" className="btn btn-outline btn-sm">
                Track order <span className="arrow">→</span>
              </Link>
            </div>
            <div className="panel card-pad">
              <span className="eyebrow no-line">03</span>
              <h2 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500 }}>
                Contact our team
              </h2>
              <p className="muted small">
                {supportEmail ? (
                  <>
                    Email <a href={`mailto:${supportEmail}`} style={{ textDecoration: "underline" }}>{supportEmail}</a> or use the contact form — messages land directly in our support inbox.
                  </>
                ) : (
                  "Use the contact form and your message lands directly in our support inbox."
                )}
                {site.whatsappNumber ? (
                  <>
                    {" "}Or message us on WhatsApp at{" "}
                    <a href={whatsappHref(site.whatsappNumber, "Hello ORVA, I need help with an order.")} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>
                      {whatsappDisplay(site.whatsappNumber)}
                    </a>
                    .
                  </>
                ) : null}
              </p>
              <div className="flex gap-2 wrap">
                <Link href="/contact" className="btn btn-outline btn-sm">
                  Contact form <span className="arrow">→</span>
                </Link>
                {site.whatsappNumber ? (
                  <a href={whatsappHref(site.whatsappNumber, "Hello ORVA, I need help with an order.")} target="_blank" rel="noopener noreferrer" className="btn btn-success btn-sm">
                    <IconWhatsApp size={16} /> WhatsApp us
                  </a>
                ) : null}
              </div>
            </div>
          </div>

          <div className="section-head" style={{ marginTop: 56 }}>
            <div>
              <span className="eyebrow">FAQ</span>
              <h2 style={{ marginTop: 10 }}>Frequently asked questions</h2>
            </div>
          </div>
          <div className="faq-list">
            {faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p className="muted">{f.a}</p>
              </details>
            ))}
          </div>

          <div className="panel card-pad mt-4" style={{ textAlign: "center" }}>
            <h2 className="serif" style={{ fontSize: "1.8rem", fontWeight: 500, marginTop: 0 }}>
              Still stuck?
            </h2>
            <p className="muted small">Our team can help with orders, refunds, vendor questions and account issues.</p>
            <div className="flex gap-2 wrap" style={{ justifyContent: "center" }}>
              <Link href="/contact" className="btn btn-sm">
                Contact us <span className="arrow">→</span>
              </Link>
              <Link href="/policies/returns" className="btn btn-outline btn-sm">
                Returns policy
              </Link>
              <Link href="/policies/shipping" className="btn btn-outline btn-sm">
                Shipping policy
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
