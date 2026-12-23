import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentAdmin } from "@/lib/server/auth";
import { AdminAuthShell } from "@/components/admin/AdminAuthShell";
import { AdminSetupForm } from "@/components/admin/AdminAuthForms";

export const dynamic = "force-dynamic";

async function adminCount() {
  const db = await getDb();
  const r = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM admins");
  return Number(r.rows[0]?.c ?? 0);
}

export default async function AdminSetupPage() {
  if ((await adminCount()) > 0) {
    const admin = await getCurrentAdmin();
    redirect(admin ? "/admin" : "/admin/login");
  }
  return (
    <AdminAuthShell
      eyebrow="First-run setup"
      title="Create the first administrator."
      subtitle="This one-time step creates the super admin account for ORVA. It only works while no administrator exists and requires the setup token from your server environment."
    >
      <AdminSetupForm />
    </AdminAuthShell>
  );
}
