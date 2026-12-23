import Link from "next/link";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentVendor } from "@/lib/server/auth";
import { getCategories } from "@/lib/server/catalog";
import { getEditableProduct } from "@/lib/server/catalog-admin";
import { ProductEditor } from "@/components/portal/ProductEditor";

export const dynamic = "force-dynamic";

export default async function VendorEditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = await getCurrentVendor();
  if (!vendor) redirect("/vendor/login");
  if (vendor.status !== "approved") redirect("/vendor/dashboard");
  const db = await getDb();
  const [categories, product] = await Promise.all([getCategories(db, { activeOnly: true }), getEditableProduct(db, id)]);
  if (!product) {
    return (
      <div className="empty-state">
        <h3>Product not found</h3>
        <p>This product may have been deleted.</p>
        <Link href="/vendor/dashboard/products" className="btn btn-sm">
          Back to products
        </Link>
      </div>
    );
  }
  if (product.vendorId !== vendor.id) {
    return (
      <div className="empty-state">
        <h3>Not your product</h3>
        <p>You can only edit products that belong to your store.</p>
        <Link href="/vendor/dashboard/products" className="btn btn-sm">
          Back to products
        </Link>
      </div>
    );
  }
  return (
    <>
      <div className="page-title-row">
        <div>
          <span className="eyebrow">Edit listing</span>
          <h1 className="serif">{product.name}</h1>
          <p className="muted small">
            Current status: {product.status} · {product.approvalStatus.replace("_", " ")}
            {product.rejectionReason ? ` — reviewer note: ${product.rejectionReason}` : ""}
          </p>
        </div>
        {product.status === "published" && product.approvalStatus === "approved" ? (
          <Link href={`/product/${product.slug}`} className="btn btn-outline btn-sm" target="_blank">
            View live page ↗
          </Link>
        ) : null}
      </div>
      <ProductEditor mode="vendor" productId={product.id} categories={categories.map((c) => ({ id: c.id, name: c.name }))} cancelHref="/vendor/dashboard/products" listHref="/vendor/dashboard/products" />
    </>
  );
}
