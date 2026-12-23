import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getDb } from "@/lib/server/db";
import { getCurrentCustomer } from "@/lib/server/auth";
import { listAddresses } from "@/lib/server/account";
import { AddressManager } from "@/components/account/AccountForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Addresses", robots: { index: false, follow: false } };

export default async function AccountAddressesPage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?next=/account/addresses");
  const db = await getDb();
  const addresses = await listAddresses(db, customer.id);
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Delivery</span>
          <h1 className="serif">Addresses.</h1>
        </div>
      </div>
      <AddressManager initial={addresses} />
    </>
  );
}
