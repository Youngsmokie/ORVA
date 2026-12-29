import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: {
    default: "ORVA — More to Discover | Curated Multi-Vendor Marketplace",
    template: "%s | ORVA",
  },
  description:
    "ORVA is a curated multi-vendor marketplace for Home & Living, Electronics, Gifts and Lifestyle essentials — quality products from trusted independent vendors, delivered across Ghana.",
  applicationName: "ORVA",
  keywords: ["ORVA", "online marketplace Ghana", "Home & Living", "Electronics", "Gifts", "Lifestyle", "multi-vendor store"],
  openGraph: {
    title: "ORVA — More to Discover",
    description: "Premium quality. Unmatched convenience. All in one place.",
    siteName: "ORVA",
    type: "website",
    images: ["/images/hero-vase.jpg"],
  },
  twitter: { card: "summary_large_image", title: "ORVA — More to Discover", description: "Curated multi-vendor marketplace." },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0b1b2b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="font-sans">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

