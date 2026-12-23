import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { getCurrentAdmin } from "@/lib/server/auth";
import { AdminAuthShell } from "@/components/admin/AdminAuthShell";
import { AdminLoginForm } from "@/components/admin/AdminAuthForms";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const db = await getDb();
  const r = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM admins");
  if (Number(r.rows[0]?.c ?? 0) === 0) redirect("/admin/setup");
  const admin = await getCurrentAdmin();
  if (admin) redirect("/admin");
  return (
    <AdminAuthShell eyebrow="Staff area" title="Admin sign in." subtitle="Sign in to manage orders, vendors, products, payments and support for ORVA.">
      <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
        <AdminLoginForm />
      </Suspense>
    </AdminAuthShell>
  );
}
