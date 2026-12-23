import { getDb } from "@/lib/server/db";
import { getPublicSettings } from "@/lib/server/settings";

/** Shows a config note when optional business/contact details have not been filled in yet. */
export async function PlaceholderNote() {
  const db = await getDb();
  const { site } = await getPublicSettings(db);
  const missing: string[] = [];
  if (!site.contactEmail && !site.supportEmail) missing.push("contact email");
  if (!site.supportPhone && !site.whatsappNumber) missing.push("phone / WhatsApp");
  if (!site.addressLine && !site.city) missing.push("business address");
  if (missing.length === 0) return null;
  return (
    <div className="container" style={{ paddingBottom: 28 }}>
      <p className="muted tiny" style={{ margin: 0 }}>
        Some ORVA business details ({missing.join(", ")}) haven&apos;t been published yet — an administrator can add them under Admin → Settings → Site.
      </p>
    </div>
  );
}
