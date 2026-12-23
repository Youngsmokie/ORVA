import { getCurrentCustomer } from "@/lib/server/auth";
import { AccountSidebar } from "@/components/account/AccountSidebar";

export const dynamic = "force-dynamic";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const customer = await getCurrentCustomer();
  if (!customer) return <>{children}</>;
  return (
    <div className="container" style={{ paddingTop: 28 }}>
      <div className="account-layout">
        <AccountSidebar name={`${customer.first_name} ${customer.last_name}`.trim()} email={customer.email} />
        <div className="account-main">{children}</div>
      </div>
    </div>
  );
}
