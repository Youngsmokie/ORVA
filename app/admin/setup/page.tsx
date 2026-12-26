import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentAdmin } from "@/lib/server/auth";
import { AdminAuthShell } from "@/components/admin/AdminAuthShell";
import { AdminSetupForm } from "@/components/admin/AdminAuthForms";
import { getSetupToken } from "@/lib/server/runtime-config";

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
  // On a hosted deployment the generated token file cannot be read by anyone.
  // Setup only works there when ADMIN_SETUP_TOKEN is set in the hosting env.
  const setup = getSetupToken();
  const hosted = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
  const locked = setup.source !== "env" && (process.env.NODE_ENV === "production" || hosted);
  if (locked) {
    return (
      <AdminAuthShell
        eyebrow="First-run setup"
        title="Setup is locked."
        subtitle="The first administrator can only be created once the setup token is configured on this server."
      >
        <div className="notice warn" role="alert">
          <strong>ADMIN_SETUP_TOKEN is not set on this deployment.</strong>
          <p className="small" style={{ margin: "8px 0 0" }}>
            Add <code>ADMIN_SETUP_TOKEN</code> (a long random value) to the Production environment variables in your hosting panel, then redeploy. After that, reload this page and enter the same token to create the first admin account.
          </p>
        </div>
      </AdminAuthShell>
    );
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
