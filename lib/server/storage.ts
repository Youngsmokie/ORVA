import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { randomToken } from "./crypto";
import { ApiError } from "./http";
import { getSupabaseConfig } from "./runtime-config";

/**
 * Storage abstraction:
 *  - Supabase configured → Supabase Storage (public bucket "orva-media", private "orva-private").
 *  - Not configured → local disk under data/uploads, served by /api/media/[...path].
 * Supabase credentials are only ever read server-side.
 */

export type UploadResult = {
  url: string;
  storagePath: string | null;
  provider: "supabase" | "local";
  bucket?: string;
  fileName: string;
  size: number;
  mime: string;
};

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
const DOC_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  ...IMAGE_TYPES,
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_DOC_BYTES = 10 * 1024 * 1024;

export type UploadFolder = "products" | "vendors" | "site" | "documents";

function safeFolder(folder: UploadFolder): string {
  return ["products", "vendors", "site", "documents"].includes(folder) ? folder : "products";
}

function randomName(ext: string): string {
  const d = new Date();
  const ym = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${ym}/${randomToken(12)}.${ext}`;
}

export type SupabaseStorage = {
  configured: boolean;
  url: string;
  serviceKey: string;
  mediaBucket: string;
  privateBucket: string;
};

export function supabaseStorage(): SupabaseStorage {
  const cfg = getSupabaseConfig();
  return {
    configured: Boolean(cfg.url && cfg.serviceRoleKey),
    url: cfg.url,
    serviceKey: cfg.serviceRoleKey,
    mediaBucket: cfg.mediaBucket,
    privateBucket: cfg.privateBucket,
  };
}

export async function supabaseFetch(s: SupabaseStorage, apiPath: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: any; text: string }> {
  const res = await fetch(`${s.url}${apiPath}`, {
    ...init,
    headers: {
      apikey: s.serviceKey,
      Authorization: `Bearer ${s.serviceKey}`,
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* not json */
  }
  return { ok: res.ok, status: res.status, data, text };
}

export async function uploadFileToStorage(
  file: File,
  opts: { folder: UploadFolder; kind?: "image" | "document"; isPrivate?: boolean },
): Promise<UploadResult> {
  const kind = opts.kind || "image";
  const typeMap = kind === "document" ? DOC_TYPES : IMAGE_TYPES;
  const mime = (file.type || "").toLowerCase();
  const ext = typeMap[mime];
  if (!ext) {
    throw new ApiError(400, kind === "document" ? "Unsupported file type. Upload a PDF, JPG, PNG, WEBP or GIF." : "Unsupported image type. Upload a JPG, PNG, WEBP, GIF or AVIF image.");
  }
  const max = kind === "document" ? MAX_DOC_BYTES : MAX_IMAGE_BYTES;
  if (file.size <= 0) throw new ApiError(400, "The file is empty.");
  if (file.size > max) throw new ApiError(400, `File is too large. Maximum size is ${Math.round(max / (1024 * 1024))}MB.`);

  const bytes = Buffer.from(await file.arrayBuffer());
  // Basic magic-number check (blocks spoofed content types).
  const head = bytes.subarray(0, 12);
  const sigOk =
    (ext === "jpg" && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) ||
    (ext === "png" && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) ||
    (ext === "gif" && head.subarray(0, 3).toString("ascii") === "GIF") ||
    (ext === "webp" && head.subarray(0, 4).toString("ascii") === "RIFF" && head.subarray(8, 12).toString("ascii") === "WEBP") ||
    (ext === "pdf" && head.subarray(0, 4).toString("ascii") === "%PDF") ||
    (ext === "avif" && head.subarray(4, 8).toString("ascii") === "ftyp");
  if (!sigOk) throw new ApiError(400, "This file does not look like a valid " + ext.toUpperCase() + " file.");

  const folder = safeFolder(opts.folder);
  const name = `${folder}/${randomName(ext)}`;
  const s = supabaseStorage();
  const isPrivate = Boolean(opts.isPrivate);
  const bucket = isPrivate ? s.privateBucket : s.mediaBucket;

  if (s.configured) {
    const up = await supabaseFetch(s, `/storage/v1/object/${encodeURIComponent(bucket)}/${name}`, {
      method: "POST",
      headers: { "Content-Type": mime, "x-upsert": "false", "Cache-Control": "public, max-age=31536000, immutable" },
      body: bytes,
    });
    if (!up.ok) {
      throw new ApiError(502, `Supabase Storage upload failed (${up.status}): ${up.data?.message || up.text.slice(0, 160) || "unknown error"}`);
    }
    return {
      url: isPrivate ? "" : `${s.url}/storage/v1/object/public/${bucket}/${name}`,
      storagePath: `${bucket}/${name}`,
      provider: "supabase",
      bucket,
      fileName: name,
      size: bytes.length,
      mime,
    };
  }

  // Local fallback (no Supabase configured yet).
  const root = path.join(process.cwd(), "data", "uploads");
  const target = path.join(root, name);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, bytes);
  return {
    url: `/api/media/${name}`,
    storagePath: isPrivate ? `local-private/${name}` : `local/${name}`,
    provider: "local",
    fileName: name,
    size: bytes.length,
    mime,
  };
}

/** Resolve a locally-stored file path safely (prevents path traversal). */
export function localUploadPath(segments: string[]): string | null {
  const root = path.join(process.cwd(), "data", "uploads");
  const rel = segments.map((s) => s.replace(/\\/g, "/")).join("/");
  if (rel.includes("..") || rel.startsWith("/") || /^[a-zA-Z]:/.test(rel)) return null;
  const full = path.resolve(root, rel);
  if (!full.startsWith(path.resolve(root))) return null;
  return full;
}

export const LOCAL_MEDIA_ROUTE_PREFIX = "/api/media/";
export const SUPABASE_MEDIA_ROUTE_PREFIX = "/supabase-media/";

/** Admin helper: ensure both storage buckets exist in Supabase. */
export async function ensureStorageBuckets(publicRead = true): Promise<{ bucket: string; created: boolean; error?: string; public?: boolean; ok: boolean }[]> {
  const s = supabaseStorage();
  if (!s.configured) return [];
  const results: { bucket: string; created: boolean; error?: string; public?: boolean; ok: boolean }[] = [];
  for (const [bucket, isPublic] of [
    [s.mediaBucket, publicRead],
    [s.privateBucket, false],
  ] as [string, boolean][]) {
    const get = await supabaseFetch(s, `/storage/v1/bucket/${encodeURIComponent(bucket)}`, { method: "GET" });
    if (get.ok) {
      results.push({ bucket, created: false, public: Boolean(get.data?.public), ok: true });
      continue;
    }
    const create = await supabaseFetch(s, "/storage/v1/bucket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: bucket,
        name: bucket,
        public: isPublic,
        file_size_limit: isPublic ? MAX_IMAGE_BYTES : MAX_DOC_BYTES,
        allowed_mime_types: isPublic ? Object.keys(IMAGE_TYPES) : Object.keys(DOC_TYPES),
      }),
    });
    if (create.ok) results.push({ bucket, created: true, public: isPublic, ok: true });
    else results.push({ bucket, created: false, ok: false, error: create.data?.message || create.text.slice(0, 200) || `HTTP ${create.status}` });
  }
  return results;
}

/** Admin helper: list objects in a bucket (to show storage usage). */
export async function bucketStats(): Promise<{ bucket: string; exists: boolean; fileCount: number | null; totalBytes: number | null; error?: string }[]> {
  const s = supabaseStorage();
  if (!s.configured) return [];
  const out: { bucket: string; exists: boolean; fileCount: number | null; totalBytes: number | null; error?: string }[] = [];
  for (const bucket of [s.mediaBucket, s.privateBucket]) {
    try {
      const r = await supabaseFetch(s, `/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefix: "", limit: 1000, offset: 0, sortBy: { column: "created_at", order: "desc" } }),
      });
      if (!r.ok) {
        out.push({ bucket, exists: false, fileCount: null, totalBytes: null, error: r.data?.message || r.text.slice(0, 140) || `HTTP ${r.status}` });
      } else {
        const items: any[] = Array.isArray(r.data) ? r.data : [];
        const files = items.filter((i) => i && i.id !== null && i.name);
        const total = files.reduce((sum, f) => sum + Number(f.metadata?.size || 0), 0);
        out.push({ bucket, exists: true, fileCount: files.length, totalBytes: total });
      }
    } catch (err) {
      out.push({ bucket, exists: false, fileCount: null, totalBytes: null, error: err instanceof Error ? err.message : "Request failed" });
    }
  }
  return out;
}
