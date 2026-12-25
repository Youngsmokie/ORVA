import { StoreShell } from "@/components/store/StoreShell";

// Storefront chrome reads live settings, categories, customer and cart state.
// Keep every storefront route dynamic so builds never initialize PGlite on disk.
export const dynamic = "force-dynamic";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return <StoreShell>{children}</StoreShell>;
}
