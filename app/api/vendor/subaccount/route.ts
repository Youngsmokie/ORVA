import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, route } from "@/lib/server/http";
import { requireApprovedVendor } from "@/lib/server/auth";
import { ensureVendorSubaccount, refreshVendorSubaccount } from "@/lib/server/vendor-accounts";

/** POST /api/vendor/subaccount — vendor requests (re)verification of their Paystack settlement account. */
export const POST = route(async () => {
  const vendor = await requireApprovedVendor();
  if (!vendor.settlement_bank_name || !vendor.settlement_account_number || !vendor.settlement_account_name) {
    throw new ApiError(400, "Add your settlement bank details in Store settings before requesting payout verification.");
  }
  const db = await getDb();
  const existing = (await db.query("SELECT * FROM vendor_subaccounts WHERE vendor_id = $1", [vendor.id])).rows[0];
  let result: { code: string | null; status: string; isMock: boolean; message: string };
  if (existing?.paystack_subaccount_code && existing.is_verified && existing.status === "active") {
    try {
      const fresh = await refreshVendorSubaccount(db, vendor.id);
      result = { code: fresh?.paystack_subaccount_code ?? existing.paystack_subaccount_code, status: fresh?.status ?? "active", isMock: Boolean(fresh?.is_mock), message: fresh?.is_verified ? "Your settlement account is verified and active." : "Verification is still pending with Paystack." };
    } catch {
      result = await ensureVendorSubaccount(db, vendor.id, { id: vendor.id, email: vendor.email });
    }
  } else {
    result = await ensureVendorSubaccount(db, vendor.id, { id: vendor.id, email: vendor.email });
  }
  return jsonOk({ subaccount: result, message: result.message });
});
