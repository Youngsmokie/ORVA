import { getCurrentAdmin, getCurrentVendor } from "@/lib/server/auth";
import { ApiError, jsonOk, route } from "@/lib/server/http";
import { uploadFileToStorage, type UploadFolder } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

const FOLDERS: UploadFolder[] = ["products", "vendors", "site", "documents"];

/**
 * POST /api/upload (multipart form-data: file, folder, kind?)
 * - Product / site images: approved vendors or admins.
 * - Vendor logos: any signed-in vendor or admin.
 * - Documents: stored in the PRIVATE bucket (vendor or admin); URL is never public.
 */
export const POST = route(async (req) => {
  const admin = await getCurrentAdmin();
  const vendor = await getCurrentVendor();
  if (!admin && !vendor) throw new ApiError(401, "Please sign in to upload files.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new ApiError(400, "Invalid upload request.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError(400, "Please choose a file to upload.");
  const folderRaw = String(form.get("folder") || "products") as UploadFolder;
  if (!FOLDERS.includes(folderRaw)) throw new ApiError(400, "Invalid upload folder.");
  const kind = form.get("kind") === "document" ? "document" : "image";

  if (!admin) {
    if (vendor!.status !== "approved" && folderRaw !== "vendors" && folderRaw !== "documents") {
      throw new ApiError(403, "Your vendor store must be approved before uploading listing images.");
    }
    if (folderRaw === "site") throw new ApiError(403, "Only administrators can change site artwork.");
  }
  if (folderRaw === "site" && !admin) throw new ApiError(403, "Only administrators can change site artwork.");

  const result = await uploadFileToStorage(file, {
    folder: folderRaw,
    kind,
    isPrivate: kind === "document" || folderRaw === "documents",
  });
  return jsonOk({ upload: result, message: "File uploaded." }, 201);
});
