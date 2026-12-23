import { getDb } from "@/lib/server/db";
import { ApiError, jsonOk, readJson, route } from "@/lib/server/http";
import { requireCustomer } from "@/lib/server/auth";
import { changePassword, listAddresses, listCustomerReviews, listWishlist, saveAddress, setDefaultAddress, deleteAddress, updateProfile } from "@/lib/server/account";
import { createReview } from "@/lib/server/account";
import { passwordProblem } from "@/lib/shared";

export const dynamic = "force-dynamic";

/** PATCH /api/account { action, ... } — profile, password, addresses, reviews. */
export const PATCH = route(async (req) => {
  const customer = await requireCustomer();
  const body = await readJson(req);
  const db = await getDb();
  const action = String(body.action || "");

  switch (action) {
    case "profile": {
      const res = await updateProfile(db, customer.id, { firstName: body.firstName, lastName: body.lastName, phone: body.phone, email: body.email });
      return jsonOk({ ...res, message: res.emailChanged ? "Profile updated. Please verify your new email address." : "Profile updated." });
    }
    case "password": {
      const problem = passwordProblem(String(body.newPassword || ""));
      if (problem) throw new ApiError(400, problem);
      await changePassword(db, customer.id, String(body.currentPassword || ""), String(body.newPassword || ""));
      return jsonOk({ message: "Password changed. Please sign in again." });
    }
    case "address": {
      const addressId = body.id ? String(body.id) : null;
      const savedId = await db.tx(async (q) => saveAddress(q, customer.id, body as any, addressId));
      return jsonOk({ id: savedId, addresses: await listAddresses(db, customer.id), message: addressId ? "Address updated." : "Address added." });
    }
    case "address_default": {
      await db.tx(async (q) => setDefaultAddress(q, customer.id, String(body.id || "")));
      return jsonOk({ addresses: await listAddresses(db, customer.id), message: "Default address updated." });
    }
    case "address_delete": {
      await db.tx(async (q) => deleteAddress(q, customer.id, String(body.id || "")));
      return jsonOk({ addresses: await listAddresses(db, customer.id), message: "Address removed." });
    }
    case "review": {
      const res = await createReview(db, customer.id, { productId: String(body.productId || ""), rating: Number(body.rating), title: body.title, body: body.body });
      return jsonOk({ id: res.id, message: "Thank you — your review is now published." }, 201);
    }
    default:
      throw new ApiError(400, "Unknown account action.");
  }
});

/** GET /api/account — addresses + wishlist ids for the signed-in customer. */
export const GET = route(async () => {
  const customer = await requireCustomer();
  const db = await getDb();
  const [addresses, wishlist, reviews] = await Promise.all([listAddresses(db, customer.id), listWishlist(db, customer.id), listCustomerReviews(db, customer.id)]);
  return jsonOk({ addresses, wishlist: wishlist.map((w) => w.productId), reviews });
}, { csrf: false });
