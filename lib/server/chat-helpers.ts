import "server-only";
import { cookies } from "next/headers";

export async function guestChatToken(): Promise<string | null> {
  try {
    const jar = await cookies();
    return jar.get("orva_chat")?.value || null;
  } catch {
    return null;
  }
}
