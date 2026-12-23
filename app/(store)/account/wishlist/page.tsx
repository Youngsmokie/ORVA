import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listWishlist } from "@/lib/server/account";
import { WishlistClient } from "@/components/account/AccountForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Wishlist", robots: { index: false, follow: false } };

export default async function AccountWishlistPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?next=/account/wishlist");
  const db = await getDb();
  const items = await listWishlist(db, customer.id);
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Saved for later</span>
          <h1 className="serif">Wishlist.</h1>
        </div>
      </div>
      <WishlistClient initial={items} />
    </>
  );
}
