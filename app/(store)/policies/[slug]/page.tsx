import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getPublicSettings } from "@/lib/server/settings";
import { formatDateTime, formatMoney } from "@/lib/shared";

export const dynamic = "force-dynamic";

const POLICIES = {
  privacy: { title: "Privacy Policy", intro: "How ORVA collects, uses and protects your personal information." },
  terms: { title: "Terms of Service", intro: "The terms that apply when you shop, sell or interact with ORVA." },
  returns: { title: "Returns & Refunds Policy", intro: "How returns, refunds and cancellations work on ORVA." },
  shipping: { title: "Shipping & Delivery Policy", intro: "How orders are packed, dispatched and delivered." },
} as const;

type PolicySlug = keyof typeof POLICIES;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = POLICIES[slug as PolicySlug];
  if (!p) return { title: "Policy not found" };
  return { title: p.title, description: p.intro };
}

function ContactBlock({ site }: { site: Awaited<ReturnType<typeof getPublicSettings>>["site"] }) {
  const email = site.contactEmail || site.supportEmail;
  return (
    <p>
      Questions about this policy? Email{" "}
      {email ? (
        <a href={`mailto:${email}`} style={{ textDecoration: "underline" }}>
          {email}
        </a>
      ) : (
        <em>[contact email to be configured]</em>
      )}{" "}
      or use our{" "}
      <Link href="/contact" style={{ textDecoration: "underline" }}>
        contact form
      </Link>
      .
    </p>
  );
}

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const meta = POLICIES[slug as PolicySlug];
  if (!meta) notFound();
  const db = await getDb();
  const settings = await getPublicSettings(db);
  const site = settings.site;
  const commerce = settings.commerce;
  const updated = formatDateTime(new Date().toISOString());

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Policies</span> <span>/</span> <span>{meta.title}</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>{meta.title}.</h1>
          <p>{meta.intro}</p>
        </div>
      </section>

      <div className="container" style={{ paddingTop: 34, paddingBottom: 50 }}>
        <div className="grid-2-1" style={{ gap: 40, alignItems: "start" }}>
          <article className="prose policy-body">
            <p className="muted tiny">Last updated: {updated}</p>

            {slug === "privacy" ? (
              <>
                <h2>1. Who we are</h2>
                <p>
                  ORVA (&ldquo;ORVA&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) operates this multi-vendor marketplace, where independent vendors and ORVA own-label products are sold together. Our registered business name, registration details and registered address are:{" "}
                  <strong>{site.addressLine || site.city ? [site.addressLine, site.city, site.country].filter(Boolean).join(", ") : "[to be configured by the store administrator]"}</strong>.
                </p>
                <h2>2. Information we collect</h2>
                <ul>
                  <li>
                    <strong>Account information:</strong> your name, email address, phone number and a securely hashed password. We never store passwords in plain text.
                  </li>
                  <li>
                    <strong>Order and delivery information:</strong> products ordered, delivery/pickup details, order notes and delivery status.
                  </li>
                  <li>
                    <strong>Payment information:</strong> payments are processed by Paystack. We receive transaction references, status, amounts and limited payment metadata (such as channel and last digits) — we never receive or store full card numbers.
                  </li>
                  <li>
                    <strong>Support conversations:</strong> messages you send to our support chat, assistant or contact form, and any contact details you provide.
                  </li>
                  <li>
                    <strong>Vendor information:</strong> business details, contact details, settlement/bank details (stored to set up Paystack subaccounts and process payouts) and uploaded documents.
                  </li>
                  <li>
                    <strong>Technical information:</strong> security logs such as IP address and limited session/rate-limiting data used to protect the service.
                  </li>
                </ul>
                <h2>3. How we use your information</h2>
                <ul>
                  <li>To create and manage your account and process orders, payments, refunds and deliveries.</li>
                  <li>To communicate with you about orders, account verification, support requests and, where permitted, service updates.</li>
                  <li>To review vendor applications, prevent fraud and abuse, and keep the marketplace safe.</li>
                  <li>To calculate vendor commissions and process split payments and settlement reports through Paystack.</li>
                  <li>To comply with legal, tax and accounting obligations.</li>
                </ul>
                <h2>4. Who we share information with</h2>
                <p>We share only what is needed with:</p>
                <ul>
                  <li>
                    <strong>Vendors</strong> — the order details required to fulfil their items (items, quantity, delivery/contact details and order notes).
                  </li>
                  <li>
                    <strong>Paystack</strong> — to process payments, splits, subaccounts and refunds.
                  </li>
                  <li>
                    <strong>Service providers</strong> — hosting, database/storage, email, messaging and AI support providers used to operate ORVA.
                  </li>
                  <li>
                    <strong>Authorities</strong> — where required by law or to protect rights, safety and security.
                  </li>
                </ul>
                <h2>5. Storage, security and retention</h2>
                <p>
                  Data is stored in our managed database and object storage with access controls and row-level security. Administrative access is restricted, logged and can be protected with two-factor authentication. We keep personal data for as long as needed to provide the service, resolve disputes, prevent fraud and meet legal obligations.
                </p>
                <h2>6. Your choices and rights</h2>
                <p>
                  You can update your profile and addresses from your account. Depending on where you live, you may have rights to access, correct, delete or restrict processing of your personal data, or object to certain uses. To make a request, contact us using the details below. We may need to verify your identity before acting.
                </p>
                <h2>7. Cookies</h2>
                <p>
                  We use strictly necessary cookies and similar storage for sign-in sessions, shopping bags, guest order access and security. We do not use advertising trackers on ORVA.
                </p>
                <h2>8. Children</h2>
                <p>ORVA is not intended for children under 18, and we do not knowingly collect their personal information.</p>
                <h2>9. Changes and contact</h2>
                <p>We may update this policy; the &ldquo;last updated&rdquo; date shows the latest version. Material changes will be highlighted on the site.</p>
                <ContactBlock site={site} />
              </>
            ) : null}

            {slug === "terms" ? (
              <>
                <h2>1. About these terms</h2>
                <p>
                  These Terms of Service govern your use of ORVA, including buying products, creating an account, selling as a vendor and using our support channels. By using ORVA you agree to these terms. If you do not agree, please do not use the service.
                </p>
                <h2>2. Who can use ORVA</h2>
                <p>You must be at least 18 years old (or have permission from a parent or guardian) and provide accurate, current information. You are responsible for keeping your login details secure and for activity under your account.</p>
                <h2>3. Marketplace role</h2>
                <p>
                  ORVA is a marketplace. Some products are sold directly by ORVA; others are sold by independent vendors who are approved to sell on the platform. On product pages we identify the seller. Vendors are responsible for their listings, product quality, stock accuracy and fulfilment, while ORVA provides the platform, payment processing integration, customer support and dispute assistance.
                </p>
                <h2>4. Accounts and security</h2>
                <p>We may suspend or close accounts that breach these terms, engage in fraud or abuse, or create risk for other users. Notify us promptly if you suspect unauthorized access to your account.</p>
                <h2>5. Orders, prices and payment</h2>
                <ul>
                  <li>All prices are shown in {commerce.currency} unless stated otherwise. Prices and availability may change; the price shown at checkout applies to your order.</li>
                  <li>Adding items to a bag does not reserve them. Stock is reserved when an order is placed and only for a limited payment window shown on the order.</li>
                  <li>Payments are processed by Paystack. An order is only treated as paid after payment is verified on our server. We never ask you to pay outside ORVA&apos;s checkout.</li>
                  <li>If payment fails or expires, the order is not completed and reserved stock is released. You may retry payment or place a new order.</li>
                  <li>We may cancel and refund an order if an item becomes unavailable, a pricing error occurs, or fraud is suspected.</li>
                </ul>
                <h2>6. Delivery and risk</h2>
                <p>Delivery estimates are estimates, not guarantees. Risk passes to you on delivery or collection. See our Shipping &amp; Delivery Policy and Returns &amp; Refunds Policy for details.</p>
                <h2>7. Reviews and content</h2>
                <p>You may only leave reviews for products you have purchased and received. Reviews must be honest, lawful and not misleading. We may remove content that breaches these terms. By posting a review or other content you allow ORVA to display and use it on the platform.</p>
                <h2>8. Selling on ORVA</h2>
                <p>
                  Vendors must apply, be approved and keep their information accurate. Vendor sales are subject to a commission set out in the vendor dashboard and on each order. Payouts of the vendor&apos;s share are made through Paystack subaccounts and dynamic splits. We may withhold or adjust payouts for refunds, chargebacks, fraud or breaches. ORVA may suspend a vendor for poor performance, policy breaches or customer harm.
                </p>
                <h2>9. Prohibited activity</h2>
                <p>You must not misuse ORVA, attempt to access other users&apos; data, upload malicious files, scrape the platform, manipulate reviews or prices, or list illegal, unsafe or counterfeit products.</p>
                <h2>10. Liability</h2>
                <p>
                  ORVA provides the platform with reasonable skill and care. To the fullest extent permitted by law, ORVA is not liable for indirect or consequential loss, and our total liability for any order is limited to the amount paid for that order. Nothing in these terms limits rights you have under applicable consumer law.
                </p>
                <h2>11. Governing law and changes</h2>
                <p>
                  These terms are governed by the laws of <strong>{site.country || "Ghana"}</strong>, and disputes are subject to the courts of that jurisdiction. We may update these terms; continued use after changes means you accept the updated terms.
                </p>
                <ContactBlock site={site} />
              </>
            ) : null}

            {slug === "returns" ? (
              <>
                <h2>1. Your return window</h2>
                <p>
                  {commerce.returnWindowDays > 0 ? (
                    <>
                      Eligible items can be returned within <strong>{commerce.returnWindowDays} days</strong> of delivery or collection.
                    </>
                  ) : (
                    <>The return window for eligible items will be published in this policy once configured by the store administrator.</>
                  )}{" "}
                  The window runs from the date the order is marked delivered or collected.
                </p>
                <h2>2. What can be returned</h2>
                <ul>
                  <li>Items must be unused, in their original condition and packaging, with all accessories and tags included.</li>
                  <li>You&apos;ll need your order number (in your confirmation email) and a short reason for the return.</li>
                  <li>For damaged, defective or incorrect items, contact us as soon as possible after delivery with photos where helpful.</li>
                </ul>
                <h2>3. What can&apos;t be returned</h2>
                <ul>
                  <li>Items that are used, damaged after delivery, missing parts or not in resalable condition, unless faulty.</li>
                  <li>Items that are personalised, made to order, perishable, or intimate/beauty products opened after delivery, for hygiene reasons.</li>
                  <li>Digital items or gift cards once delivered or redeemed.</li>
                </ul>
                <h2>4. How to request a return or refund</h2>
                <ol>
                  <li>
                    Contact us through <Link href="/contact">our contact form</Link> or your order page with your order number and reason.
                  </li>
                  <li>We&apos;ll confirm whether the item is eligible and tell you how to send it back or hand it over.</li>
                  <li>Once the returned item is received and inspected by the seller (or ORVA), we&apos;ll approve or decline the refund and explain any deduction (for example, missing parts).</li>
                </ol>
                <h2>5. Refunds</h2>
                <p>
                  Approved refunds are processed through Paystack to your original payment method. Refund timing is also shown on the order page. Depending on your bank or mobile money provider, it can take extra time for the funds to appear. Delivery fees are refunded where the whole order is returned because of our error or a faulty item; otherwise they may be non-refundable.
                </p>
                <h2>6. Cancellations</h2>
                <p>You can ask to cancel an order before it is dispatched. Once an order is on its way, the return process applies. Unpaid orders can simply be left to expire or cancelled.</p>
                <h2>7. Failed or reversed payments</h2>
                <p>If a payment fails, no completed order exists and no charge is taken for that attempt. If money was debited for a failed or duplicate attempt, contact us with the payment reference and your bank will reverse any failed authorisation through Paystack.</p>
                <h2>8. Split orders</h2>
                <p>Orders containing items from multiple sellers may need to be returned to each seller separately. Refunds are allocated per item so each seller&apos;s share and ORVA&apos;s commission are reversed correctly.</p>
                <ContactBlock site={site} />
              </>
            ) : null}

            {slug === "shipping" ? (
              <>
                <h2>1. Where we deliver</h2>
                <p>
                  ORVA delivers across <strong>{site.country || "Ghana"}</strong> and to addresses entered at checkout. Delivery availability and timelines may vary by location and by seller.
                </p>
                <h2>2. Delivery fees</h2>
                <ul>
                  <li>Standard delivery fee: <strong>{commerce.deliveryFeeMinor === 0 ? "Free" : formatMoney(commerce.deliveryFeeMinor)}</strong> per order.</li>
                  <li>
                    Free delivery:{" "}
                    {commerce.freeDeliveryThresholdMinor > 0 ? (
                      <>
                        orders of <strong>{formatMoney(commerce.freeDeliveryThresholdMinor)}</strong> or more qualify for free standard delivery.
                      </>
                    ) : (
                      <>not currently offered.</>
                    )}
                  </li>
                  <li>Any delivery fee and total are always shown in your bag and at checkout before you pay.</li>
                </ul>
                <h2>3. Dispatch and delivery estimates</h2>
                <p>
                  {commerce.deliveryEstimate ? `Typical delivery time: ${commerce.deliveryEstimate}.` : "Delivery estimates are provided at checkout once configured."} Orders are prepared after payment is verified. Some orders contain items from more than one seller and may arrive in separate parcels, each with its own tracking details on your order page.
                </p>
                {commerce.standardDeliveryNote ? <p>{commerce.standardDeliveryNote}</p> : null}
                <h2>4. Pickup</h2>
                <p>
                  {commerce.pickupEnabled
                    ? "Pickup is available for eligible orders. You'll be contacted with pickup details once your order is ready. No delivery fee applies to pickup."
                    : "Pickup is not currently available for new orders."}
                </p>
                <h2>5. Tracking your order</h2>
                <p>
                  Use the <Link href="/track">Track order</Link> page or your account order page to see fulfilment status, courier and tracking number. Sellers update these details as your order moves.
                </p>
                <h2>6. Failed deliveries and delays</h2>
                <p>Please make sure your phone number and address are correct. If delivery fails or is delayed, we&apos;ll contact you to arrange another attempt. Extra fees may apply if a delivery fails because of an incorrect address or repeated unavailability.</p>
                <h2>7. Damaged or missing items</h2>
                <p>Report damaged or missing items as soon as possible (and within the return window). See our Returns &amp; Refunds Policy for how we put things right.</p>
                <ContactBlock site={site} />
              </>
            ) : null}
          </article>

          <aside className="panel card-pad" style={{ position: "sticky", top: 96 }}>
            <span className="eyebrow no-line">Policies</span>
            <nav className="stack mt-2" aria-label="Policies">
              {(Object.keys(POLICIES) as PolicySlug[]).map((k) => (
                <Link key={k} href={`/policies/${k}`} className={k === slug ? "strong" : "muted"} style={{ textDecoration: k === slug ? "underline" : "none" }}>
                  {POLICIES[k].title}
                </Link>
              ))}
            </nav>
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "18px 0" }} />
            <p className="muted tiny" style={{ marginTop: 0 }}>
              These policies are a starting template for the ORVA marketplace and cover how the platform operates. The store administrator should review and add ORVA&apos;s registered business details and any jurisdiction-specific terms.
            </p>
            <Link href="/contact" className="btn btn-outline btn-sm btn-block">
              Ask a question
            </Link>
          </aside>
        </div>
      </div>
    </>
  );
}
