import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireAdmin, audit } from "@/lib/server/auth";
import { newId, slugify, str, int } from "@/lib/server/compat";

export const dynamic = "force-dynamic";

/** PATCH /api/admin/categories/[id] */
export const PATCH = route(async (req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const existing = (await db.query("SELECT * FROM categories WHERE id = $1", [String(id)])).rows[0];
  if (!existing) throw new ApiError(404, "Category not found.");
  const body = await readJson(req);
  const name = body.name !== undefined ? str(body.name, 80) : existing.name;
  if (name.length < 2) throw new ApiError(400, "Category name is required.");
  const imageUrl = body.imageUrl !== undefined ? str(body.imageUrl, 500) || null : existing.image_url;
  if (imageUrl && !(imageUrl.startsWith("/") || imageUrl.startsWith("https://"))) throw new ApiError(400, "Image must be an uploaded image or https:// URL.");
  if (name.toLowerCase() !== existing.name.toLowerCase()) {
    const dup = await db.query("SELECT id FROM categories WHERE lower(name) = lower($1) AND id <> $2", [name, String(id)]);
    if (dup.rows[0]) throw new ApiError(409, "Another category already uses this name.");
  }
  let slug = existing.slug;
  if (body.slug !== undefined && slugify(String(body.slug)) !== existing.slug) {
    const root = slugify(String(body.slug)) || existing.slug;
    const taken = await db.query("SELECT id FROM categories WHERE slug = $1 AND id <> $2", [root, String(id)]);
    slug = taken.rows[0] ? `${root}-${Date.now().toString(36).slice(-4)}` : root;
  }
  await db.query(
    "UPDATE categories SET name = $2, slug = $3, description = $4, image_url = $5, sort_order = $6, is_active = $7, updated_at = now() WHERE id = $1",
    [String(id), name, slug, body.description !== undefined ? str(body.description, 500) || null : existing.description, imageUrl, body.sortOrder !== undefined ? int(body.sortOrder, 0) : existing.sort_order, body.isActive !== undefined ? Boolean(body.isActive) : existing.is_active],
  );
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "category.updated", entityType: "category", entityId: String(id), metadata: { name, slug } });
  return jsonOk({ id, slug, message: "Category updated." });
});

/** DELETE /api/admin/categories/[id] — only empty categories can be removed. */
export const DELETE = route(async (_req, ctx) => {
  const admin = await requireAdmin(["super_admin", "admin"]);
  const { id } = await ctx.params;
  const db = await getDb();
  const existing = (await db.query("SELECT * FROM categories WHERE id = $1", [String(id)])).rows[0];
  if (!existing) throw new ApiError(404, "Category not found.");
  const used = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM products WHERE category_id = $1", [String(id)]);
  if (Number(used.rows[0]?.c ?? 0) > 0) throw new ApiError(409, `This category still has ${used.rows[0].c} product(s). Move or delete them first (or deactivate the category instead).`);
  await db.query("DELETE FROM categories WHERE id = $1", [String(id)]);
  await audit(db, { actorType: "admin", actorId: admin.id, actorEmail: admin.email, action: "category.deleted", entityType: "category", entityId: String(id), metadata: { name: existing.name } });
  return jsonOk({ deleted: true, message: "Category deleted." });
});
