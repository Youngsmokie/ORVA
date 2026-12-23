import { jsonOk, route } from "@/lib/server/http";
import { endSession, getCurrentCustomer } from "@/lib/server/auth";

export const POST = route(async (req) => {
  const customer = await getCurrentCustomer();
  await endSession("customer");
  return jsonOk({ loggedOut: true, customerId: customer?.id ?? null });
});
