import { connection } from "next/server";
import { getDb } from "@/lib/server/db";
import { getPublicSettings } from "@/lib/server/settings";
import { getCategories } from "@/lib/server/catalog";
import { getCurrentCustomer } from "@/lib/server/auth";
import { getCartDTO, resolveCart } from "@/lib/server/cart";
import { Header } from "./Header";
import { BrandStrip, Footer } from "./Footer";
import { FloatingChat } from "./FloatingChat";
import { CartCountSync } from "@/components/Providers";

/** Shared chrome for every storefront page: header, footer, brand strip and the support chat. */
export async function StoreShell({ children }: { children: React.ReactNode }) {
  // Force per-request rendering. The shell reads the live cart, session and
  // catalog, so it must not be prerendered at build time (which would also
  // attempt to initialise the production database during `next build`).
  await connection();
  const db = await getDb();
  const [settings, categories, customer] = await Promise.all([getPublicSettings(db), getCategories(db), getCurrentCustomer()]);
  let count = 0;
  try {
    const identity = await resolveCart(db, { createIfMissing: false });
    if (identity) count = (await getCartDTO(db, identity.cartId)).itemCount;
  } catch {
    count = 0;
  }
  const site = settings.site;
  return (
    <div className="storefront">
      <CartCountSync count={count} />
      <Header
        site={site}
        categories={categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug }))}
        customer={customer ? { firstName: customer.first_name, lastName: customer.last_name } : null}
      />
      <main id="main">{children}</main>
      <BrandStrip site={site} />
      <Footer site={site} categories={categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug }))} />
      <FloatingChat signedIn={Boolean(customer)} supportEmail={site.supportEmail || site.contactEmail || ""} whatsappNumber={site.whatsappNumber} />
    </div>
  );
}
