import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentCustomer } from "@/lib/server/auth";
import { ProfileForms } from "@/components/account/AccountForms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Profile & Security", robots: { index: false, follow: false } };

export default async function AccountProfilePage() {
  const customer = await getCurrentCustomer();
  if (!customer) redirect("/login?next=/account/profile");
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Account settings</span>
          <h1 className="serif">Profile &amp; security.</h1>
        </div>
      </div>
      <ProfileForms
        initial={{
          firstName: customer.first_name,
          lastName: customer.last_name,
          email: customer.email,
          phone: customer.phone || "",
          emailVerified: Boolean(customer.email_verified_at),
        }}
      />
    </>
  );
}
