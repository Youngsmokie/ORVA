import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentAdmin } from "@/lib/server/auth";
import { getEditableProduct } from "@/lib/server/catalog-admin";
import { ProductEditor } from "@/components/portal/ProductEditor";

export const dynamic = "force-dynamic";

export default async function AdminEditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  const db = await getDb();
  const [product, cats, vendors] = await Promise.all([
    getEditableProduct(db, id),
    db.query("SELECT id, name, is_active FROM categories ORDER BY sort_order ASC"),
    db.query("SELECT id, business_name, status FROM vendors ORDER BY business_name ASC"),
  ]);
  if (!product) {
    return (
      <div className="empty-state">
        <h3>Product not found</h3>
        <p>This product may have been deleted.</p>
        <Link href="/admin/products" className="btn btn-sm">
          Back to products
        </Link>
      </div>
    );
  }
  const readOnly = admin.role === "support";
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Edit product</span>
          <h1 className="serif">{product.name}</h1>
          <p className="muted small">
            Slug: /product/{product.slug} · Status: {product.status} · Approval: {product.approvalStatus.replace("_", " ")}
            {product.vendorName ? ` · Seller: ${product.vendorName}` : " · ORVA own label"}
          </p>
        </div>
        <div className="flex gap-2 wrap">
          {product.status === "published" && product.approvalStatus === "approved" ? (
            <Link href={`/product/${product.slug}`} className="btn btn-outline btn-sm" target="_blank">
              View live page ↗
            </Link>
          ) : null}
          <Link href="/admin/products" className="btn btn-outline btn-sm">
            ← All products
          </Link>
        </div>
      </div>
      <ProductEditor
        mode="admin"
        productId={product.id}
        readOnly={readOnly}
        categories={cats.rows.map((c) => ({ id: c.id as string, name: c.is_active === false ? `${c.name} (inactive)` : (c.name as string) }))}
        vendors={vendors.rows.map((v) => ({ id: v.id as string, name: `${v.business_name}${v.status !== "approved" ? ` (${String(v.status).replace("_", " ")})` : ""}` }))}
        cancelHref="/admin/products"
        listHref="/admin/products"
      />
    </>
  );
}
