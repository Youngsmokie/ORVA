import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireVendor, audit } from "@/lib/server/auth";
import { str } from "@/lib/shared";

export const dynamic = "force-dynamic";

/** GET /api/vendor/documents — compliance documents uploaded by this vendor. */
export const GET = route(async () => {
  const vendor = await requireVendor();
  const db = await getDb();
  const rows = await db.query("SELECT id, kind, file_name, storage_path, mime_type, size_bytes, created_at FROM vendor_documents WHERE vendor_id = $1 ORDER BY created_at DESC", [vendor.id]);
  return jsonOk({
    documents: rows.rows.map((d) => ({ id: d.id, kind: d.kind, fileName: d.file_name, storagePath: d.storage_path, mimeType: d.mime_type, sizeBytes: Number(d.size_bytes || 0), createdAt: new Date(d.created_at).toISOString() })),
  });
}, { csrf: false });

/** POST /api/vendor/documents { fileName, storagePath, mimeType?, sizeBytes?, kind? } — register a document uploaded via /api/upload. */
export const POST = route(async (req) => {
  const vendor = await requireVendor();
  const body = await readJson(req);
  const fileName = str(body.fileName, 200);
  const storagePath = str(body.storagePath, 400);
  if (!fileName || !storagePath) throw new ApiError(400, "Upload the file first, then register it.");
  if (!storagePath.includes("documents/")) throw new ApiError(400, "Invalid document reference.");
  const db = await getDb();
  const rows = await db.query(
    "INSERT INTO vendor_documents (id, vendor_id, kind, file_name, storage_path, mime_type, size_bytes) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    [`vdc_${Math.random().toString(36).slice(2, 12)}`, vendor.id, str(body.kind, 40) || "document", fileName, storagePath, str(body.mimeType, 80) || null, Math.max(0, Math.trunc(Number(body.sizeBytes) || 0))],
  );
  await audit(db, { actorType: "vendor", actorId: vendor.id, actorEmail: vendor.email, action: "vendor.document_uploaded", entityType: "vendor", entityId: vendor.id, metadata: { fileName } });
  return jsonOk({ id: rows.rows[0].id, message: "Document uploaded for ORVA review." }, 201);
});
