import Link from "next/link";
import { whatsappDisplay, whatsappHref, type PublicSettings } from "@/lib/shared";
import { IconFacebook, IconInstagram, IconSnap, IconTikTok, IconWhatsApp, IconX } from "@/components/Icons";

type Site = PublicSettings["site"];
type Cat = { id: string; name: string; slug: string };

function socialLinks(site: Site): { href: string; label: string; icon: React.ReactNode }[] {
  const out: { href: string; label: string; icon: React.ReactNode }[] = [];
  const norm = (v: string, base: string) => (/^https?:\/\//.test(v) ? v : /^@?[\w.\-]+$/.test(v) ? `${base}${v.replace(/^@/, "")}` : v);
  if (site.social.instagram) out.push({ href: norm(site.social.instagram, "https://instagram.com/"), label: "Instagram", icon: <IconInstagram size={20} /> });
  if (site.social.tiktok) out.push({ href: norm(site.social.tiktok, "https://tiktok.com/@"), label: "TikTok", icon: <IconTikTok size={20} /> });
  if (site.social.x) out.push({ href: norm(site.social.x, "https://x.com/"), label: "X", icon: <IconX size={18} /> });
  if (site.social.facebook) out.push({ href: site.social.facebook, label: "Facebook", icon: <IconFacebook size={20} /> });
  if (site.social.snapchat) out.push({ href: site.social.snapchat, label: "Snapchat", icon: <IconSnap size={20} /> });
  if (site.whatsappNumber) out.push({ href: whatsappHref(site.whatsappNumber, "Hello ORVA, I'd like to ask about an order."), label: "WhatsApp", icon: <IconWhatsApp size={20} /> });
  return out;
}

export function BrandStrip({ site }: { site: Site }) {
  const socials = socialLinks(site);
  return (
    <div className="brand-strip">
      <div className="container brand-strip-inner">
        <Link href="/" className="logo" aria-label={`${site.siteName} home`}>
          {site.siteName || "ORVA"}
          <span>.</span>
        </Link>
        <span className="rule" />
        <span className="tagline">More to Discover.</span>
        <span className="rule" />
        {socials.length > 0 ? (
          <div className="socials">
            {socials.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer me" aria-label={s.label}>
                {s.icon}
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Footer({ site, categories }: { site: Site; categories: Cat[] }) {
  const socials = socialLinks(site);
  const year = new Date().getFullYear();
  // Never invent legal details: only render the registered address once it has been configured in Admin → Settings.
  const addressParts = [site.addressLine, site.city, site.country].filter((x) => x && x.trim());
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-col footer-brand">
            <Link href="/" className="logo" aria-label={`${site.siteName} home`}>
              {site.siteName || "ORVA"}
              <span>.</span>
            </Link>
            <p>{site.tagline || "A curated multi-vendor marketplace for the things you love."}</p>
            {socials.length > 0 ? (
              <div className="flex gap-2 mt-2" style={{ flexWrap: "wrap" }}>
                {socials.map((s) => (
                  <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer me" aria-label={s.label} style={{ padding: 4 }}>
                    {s.icon}
                  </a>
                ))}
              </div>
            ) : null}
          </div>
          <div className="footer-col">
            <h4>Shop</h4>
            <Link href="/shop">All products</Link>
            {categories.slice(0, 5).map((c) => (
              <Link key={c.id} href={`/shop?category=${c.slug}`}>
                {c.name}
              </Link>
            ))}
            <Link href="/vendors">Our vendors</Link>
          </div>
          <div className="footer-col">
            <h4>Help</h4>
            <Link href="/track">Track an order</Link>
            <Link href="/support">Support &amp; FAQ</Link>
            <Link href="/policies/shipping">Shipping &amp; delivery</Link>
            <Link href="/policies/returns">Returns &amp; refunds</Link>
            <Link href="/contact">Contact us</Link>
            {site.supportPhone ? <a href={`tel:${site.supportPhone.replace(/[^\d+]/g, "")}`}>{site.supportPhone}</a> : null}
            {site.whatsappNumber ? (
              <a href={whatsappHref(site.whatsappNumber, "Hello ORVA, I'd like to ask about an order.")} target="_blank" rel="noopener noreferrer">
                WhatsApp: {whatsappDisplay(site.whatsappNumber)}
              </a>
            ) : null}
          </div>
          <div className="footer-col">
            <h4>Company</h4>
            <Link href="/about">About ORVA</Link>
            <Link href="/vendor/apply">Sell on ORVA</Link>
            <Link href="/vendor/login">Vendor sign in</Link>
            <Link href="/policies/privacy">Privacy policy</Link>
            <Link href="/policies/terms">Terms of service</Link>
            {addressParts.length > 0 ? <p className="small muted" style={{ marginTop: 12 }}>{addressParts.join(", ")}</p> : null}
            {site.supportEmail ? (
              <a href={`mailto:${site.supportEmail}`} style={{ marginTop: 8 }}>
                {site.supportEmail}
              </a>
            ) : null}
          </div>
        </div>
        <div className="footer-bottom">
          <span>
            © {year} {site.siteName || "ORVA"}. All rights reserved.
          </span>
          <span>
            <Link href="/policies/privacy">Privacy</Link>
            <Link href="/policies/terms">Terms</Link>
            <Link href="/policies/returns">Refunds</Link>
            <Link href="/policies/shipping">Delivery</Link>
          </span>
        </div>
      </div>
    </footer>
  );
}
