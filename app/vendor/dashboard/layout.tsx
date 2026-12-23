import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentVendor } from "@/lib/server/auth";
import { VendorShell } from "@/components/vendor/VendorShell";

export const dynamic = "force-dynamic";

export default async function VendorDashboardLayout({ children }: { children: React.ReactNode }) {
  const vendor = await getCurrentVendor();
  if (!vendor) redirect("/vendor/login");
  const db = await getDb();
  const logo = await db.query("SELECT logo_url FROM vendors WHERE id = $1", [vendor.id]);
  return (
    <VendorShell
      vendor={{
        businessName: vendor.business_name,
        email: vendor.email,
        status: vendor.status,
        slug: vendor.slug,
        logoUrl: (logo.rows[0]?.logo_url as string | null) ?? null,
      }}
    >
      {children}
    </VendorShell>
  );
}
