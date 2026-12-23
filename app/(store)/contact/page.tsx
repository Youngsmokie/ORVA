import Link from "next/link";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getPublicSettings } from "@/lib/server/settings";
import { whatsappDisplay, whatsappHref } from "@/lib/shared";
import { ChatLauncher, ContactForm } from "@/components/store/ContactForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch with the ORVA team — questions about an order, a product, selling on ORVA or privacy requests.",
};

export default async function ContactPage() {
  const db = await getDb();
  const settings = await getPublicSettings(db);
  const site = settings.site;
  const hasEmail = Boolean(site.contactEmail || site.supportEmail);
  const hasPhone = Boolean(site.supportPhone || site.whatsappNumber);
  const hasAddress = Boolean(site.addressLine || site.city);

  const channels = [
    { label: "Customer support", value: site.supportEmail || site.contactEmail || "", href: `mailto:${site.supportEmail || site.contactEmail}` },
    { label: "General enquiries", value: site.contactEmail || "", href: `mailto:${site.contactEmail}` },
    { label: "Support phone", value: site.supportPhone || "", href: `tel:${(site.supportPhone || "").replace(/[^\d+]/g, "")}` },
    { label: "WhatsApp", value: whatsappDisplay(site.whatsappNumber), href: whatsappHref(site.whatsappNumber, "Hello ORVA, I'd like to ask about an order.") },
    { label: "Support hours", value: site.supportHours || "", href: "" },
    { label: "Address", value: [site.addressLine, site.city, site.country].filter(Boolean).join(", "), href: "" },
  ].filter((c) => c.value);

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> <span>/</span> <span>Contact</span>
          </nav>
          <h1 style={{ marginTop: 18 }}>Contact Us.</h1>
          <p>Questions about an order, a product, or selling on ORVA? We&apos;re here to help.</p>
        </div>
      </section>

      <section className="section cream">
        <div className="container">
          <div className="checkout-grid">
            <ContactForm />

            <aside>
              <div className="panel card-pad mb-2">
                <h2 className="serif" style={{ fontSize: "1.5rem", fontWeight: 500, marginTop: 0 }}>
                  Other ways to reach us
                </h2>
                {channels.length === 0 ? (
                  <p className="muted small" style={{ marginBottom: 0 }}>
                    Contact details haven&apos;t been published yet. Use the message form and our team will reply.
                  </p>
                ) : (
                  <ul className="contact-list">
                    {channels.map((c) => (
                      <li key={c.label}>
                        <span className="eyebrow no-line tiny">{c.label}</span>
                        {c.href ? (
                          <a href={c.href} target={c.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" style={{ textDecoration: "underline", wordBreak: "break-word" }}>
                            {c.value}
                          </a>
                        ) : (
                          <span>{c.value}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {!hasAddress && !hasEmail && !hasPhone ? (
                  <p className="muted tiny mt-2" style={{ marginBottom: 0 }}>
                    An administrator can add ORVA&apos;s contact email, phone, WhatsApp, support hours and address in{" "}
                    <strong>Admin → Settings → Site</strong>.
                  </p>
                ) : null}
              </div>

              <div className="panel card-pad" style={{ background: "var(--navy)", color: "var(--cream)" }}>
                <span className="eyebrow on-dark no-line">Need a quick answer?</span>
                <h2 className="serif" style={{ fontSize: "1.6rem", fontWeight: 500, margin: "8px 0" }}>
                  Ask our support assistant
                </h2>
                <p className="small" style={{ color: "rgba(243,238,230,.75)" }}>
                  Our AI assistant can answer delivery, returns and product questions instantly. If it can&apos;t help, it hands over to our human team.
                </p>
                <ChatLauncher className="btn btn-light" label="Start a live chat →" />
              </div>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}
