/* Client-side fetch helper with consistent error handling. */
export class ClientError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function api<T = any>(url: string, opts: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = opts;
  const init: RequestInit = { ...rest, headers: { ...(headers || {}) }, credentials: "same-origin" };
  if (json !== undefined) {
    (init.headers as Record<string, string>)["Content-Type"] = "application/json";
    init.body = JSON.stringify(json);
  }
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ClientError(0, "Network error — please check your connection and try again.");
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON */
  }
  if (!res.ok || data?.ok === false) {
    const fields = data?.details?.fields || data?.fields;
    throw new ClientError(res.status, data?.error || `Request failed (${res.status})`, fields);
  }
  return data as T;
}

export function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function filesToUpload(file: File, folder: string, kind: "image" | "document" = "image"): FormData {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("folder", folder);
  fd.append("kind", kind);
  return fd;
}

export async function uploadFile(file: File, folder: string, kind: "image" | "document" = "image"): Promise<{ url: string; storagePath: string | null; provider: string; fileName: string; size: number; mime: string }> {
  const res = await fetch("/api/upload", { method: "POST", body: filesToUpload(file, folder, kind), credentials: "same-origin" });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok || data?.ok === false) throw new ClientError(res.status, data?.error || "Upload failed.");
  return data.upload;
}
