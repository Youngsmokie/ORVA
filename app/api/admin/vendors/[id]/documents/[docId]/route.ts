import fs from "node:fs/promises";
import { getDb } from "@/lib/server/db";
import { ApiError, route } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/auth";
import { localUploadPath, supabaseStorage } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
};

/** GET /api/admin/vendors/[id]/documents/[docId] — admin-only, private vendor document download. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; docId: string }> }) {
  try {
    await requireAdmin(["super_admin", "admin", "support"]);
    const { id, docId } = await ctx.params;
    const db = await getDb();
    const r = await db.query("SELECT file_name, storage_path, mime_type FROM vendor_documents WHERE id = $1 AND vendor_id = $2", [String(docId), String(id)]);
    const doc = r.rows[0];
    if (!doc) return new Response("Not found", { status: 404 });
    const storagePath = String(doc.storage_path || "");
    const fileName = String(doc.file_name || "document");
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    const mime = MIME[ext] || (doc.mime_type && MIME[String(doc.mime_type).split("/").pop() || ""]) || null;
    if (!mime) return new Response("Unsupported file type", { status: 415 });
    const disposition = mime === "application/pdf" ? "attachment" : "inline";

    // Supabase Storage (private bucket) → stream through with the service-role key kept server-side.
    const s = supabaseStorage();
    if (s.configured && storagePath && !storagePath.startsWith("local-private/") && !storagePath.startsWith("local/")) {
      const resp = await fetch(`${s.url}/storage/v1/object/${storagePath.split("/").map(encodeURIComponent).join("/")}`, {
        headers: { apikey: s.serviceKey, Authorization: `Bearer ${s.serviceKey}` },
      });
      if (!resp.ok) return new Response("File not found in storage", { status: 404 });
      const buf = new Uint8Array(await resp.arrayBuffer());
      return new Response(buf, {
        headers: {
          "Content-Type": mime,
          "Content-Disposition": `${disposition}; filename="${encodeURIComponent(fileName)}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // Local private fallback: data/uploads/documents/...
    const rel = storagePath.replace(/^local-private\//, "");
    if (!rel.startsWith("documents/")) return new Response("Not found", { status: 404 });
    const full = localUploadPath(rel.split("/"));
    if (!full) return new Response("Not found", { status: 404 });
    try {
      const data = await fs.readFile(full);
      return new Response(new Uint8Array(data), {
        headers: {
          "Content-Type": mime,
          "Content-Disposition": `${disposition}; filename="${encodeURIComponent(fileName)}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      return new Response("File not found on disk", { status: 404 });
    }
  } catch (err) {
    if (err instanceof ApiError) return new Response(err.message, { status: err.status });
    return new Response("Not found", { status: 404 });
  }
}
