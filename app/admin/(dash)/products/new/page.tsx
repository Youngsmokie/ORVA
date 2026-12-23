import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentAdmin } from "@/lib/server/auth";
import { getCategories } from "@/lib/server/catalog";
import { ProductEditor } from "@/components/portal/ProductEditor";

export const dynamic = "force-dynamic";

export default async function AdminNewProductPage() {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  if (admin.role === "support") redirect("/admin/products");
  const db = await getDb();
  const [categories, vendors] = await Promise.all([
    getCategories(db, { activeOnly: false }),
    db.query("SELECT id, business_name, status FROM vendors ORDER BY business_name ASC"),
  ]);
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Catalogue</span>
          <h1 className="serif">Add a product.</h1>
          <p className="muted small">Create an ORVA own-label product or list on behalf of a vendor. Admin-created products can be published immediately.</p>
        </div>
        <Link href="/admin/products" className="btn btn-outline btn-sm">
          ← All products
        </Link>
      </div>
      <ProductEditor
        mode="admin"
        categories={categories.map((c) => ({ id: c.id, name: c.isActive === false ? `${c.name} (inactive)` : c.name }))}
        vendors={vendors.rows.map((v) => ({ id: v.id as string, name: `${v.business_name}${v.status !== "approved" ? ` (${String(v.status).replace("_", " ")})` : ""}` }))}
        cancelHref="/admin/products"
        listHref="/admin/products"
      />
    </>
  );
}
