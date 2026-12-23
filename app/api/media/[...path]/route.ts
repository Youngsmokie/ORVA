import fs from "node:fs/promises";
import { localUploadPath } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  pdf: "application/pdf",
};

/** GET /api/media/<path> — serve locally stored uploads (only public folders). */
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const segments = path || [];
  if (segments.length === 0 || segments[0] === "documents") return new Response("Not found", { status: 404 });
  const full = localUploadPath(segments);
  if (!full) return new Response("Not found", { status: 404 });
  const ext = full.split(".").pop()?.toLowerCase() || "";
  const mime = MIME[ext];
  if (!mime) return new Response("Not found", { status: 404 });
  try {
    const data = await fs.readFile(full);
    const isDoc = mime === "application/pdf";
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": mime,
        "Cache-Control": isDoc ? "private, no-store" : "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        ...(isDoc ? { "Content-Disposition": "attachment" } : {}),
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
