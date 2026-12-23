import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentAdmin } from "@/lib/server/auth";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  const db = await getDb();
  const count = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM admins");
  if (Number(count.rows[0]?.c ?? 0) === 0) redirect("/admin/setup");
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  return (
    <AdminShell admin={{ id: admin.id, name: admin.name, email: admin.email, role: admin.role, totpEnabled: Boolean(admin.totp_enabled) }}>
      {children}
    </AdminShell>
  );
}
