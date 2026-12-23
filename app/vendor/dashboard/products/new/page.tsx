import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentVendor } from "@/lib/server/auth";
import { getCategories } from "@/lib/server/catalog";
import { ProductEditor } from "@/components/portal/ProductEditor";

export const dynamic = "force-dynamic";

export default async function VendorNewProductPage() {
  const vendor = await getCurrentVendor();
  if (!vendor) redirect("/vendor/login");
  if (vendor.status !== "approved") redirect("/vendor/dashboard");
  const db = await getDb();
  const categories = await getCategories(db, { activeOnly: true });
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Catalogue</span>
          <h1 className="serif">Add a product.</h1>
          <p className="muted small">Fill in the details below. Your listing is submitted to ORVA for review before it goes live.</p>
        </div>
      </div>
      <ProductEditor mode="vendor" categories={categories.map((c) => ({ id: c.id, name: c.name }))} cancelHref="/vendor/dashboard/products" listHref="/vendor/dashboard/products" />
    </>
  );
}
