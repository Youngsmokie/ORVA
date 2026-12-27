import { StoreShell } from "@/components/store/StoreShell";

// Storefront chrome: allow Next.js to cache general site data. Pages that read cookies (cart, wishlist) stay dynamic automatically.
export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return <StoreShell>{children}</StoreShell>;
}
