import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { newId, slugify, str, int } from "@/lib/server/compat";

export const dynamic = "force-dynamic";

async function uniqueCategorySlug(db: Awaited<ReturnType<typeof getDb>>, base: string, excludeId?: string): Promise<string> {
  const root = slugify(base) || "category";
  for (let i = 0; i < 40; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const ex = await db.query("SELECT id FROM categories WHERE slug = $1 AND ($2::text IS NULL OR id <> $2)", [candidate, excludeId ?? null]);
    if (!ex.rows[0]) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

function validImage(v: string): boolean {
  if (!v) return true;
  return v.startsWith("/") || v.startsWith("https://");
}

/** GET /api/admin/categories */
export const GET = route(async () => {
  await requireAdmin(["super_admin", "admin", "support"]);
  const db = await getDb();
  const rows = await db.query(
    `SELECT c.*, (SELECT count(*)::int FROM products p WHERE p.category_id = c.id) AS product_count
     FROM categories c ORDER BY c.sort_order ASC, c.name ASC`,
  );
  return jsonOk({
    categories: rows.rows.map((c) => ({
      id: c.id, name: c.name, slug: c.slug, description: c.description || "", imageUrl: c.image_url || "", sortOrder: Number(c.sort_order), isActive: Boolean(c.is_active), productCount: Number(c.product_count || 0),
    })),
  });
}, { csrf: false });

/** POST /api/admin/categories — create a category. */
export const POST = route(async (req) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const body = await readJson(req);
  const name = str(body.name, 80);
  if (name.length < 2) throw new ApiError(400, "Category name is required.");
  const imageUrl = str(body.imageUrl, 500) || null;
  if (imageUrl && !validImage(imageUrl)) throw new ApiError(400, "Image must be an uploaded image or https:// URL.");
  const db = await getDb();
  const dup = await db.query("SELECT id FROM categories WHERE lower(name) = lower($1)", [name]);
  if (dup.rows[0]) throw new ApiError(409, "A category with this name already exists.");
  const id = newId("cat");
  const slug = await uniqueCategorySlug(db, body.slug ? String(body.slug) : name);
  await db.query(
    "INSERT INTO categories (id, name, slug, description, image_url, sort_order, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [id, name, slug, str(body.description, 500) || null, imageUrl, int(body.sortOrder, 0), body.isActive !== false],
  );
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "category.created", entityType: "category", entityId: id, metadata: { name } });
  return jsonOk({ id, slug, message: "Category created." }, 201);
});
