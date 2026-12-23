import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { AdminAuthShell } from "@/components/admin/AdminAuthShell";
import { AdminForgotForm } from "@/components/admin/AdminAuthForms";

export const dynamic = "force-dynamic";

export default async function AdminForgotPage() {
  const db = await getDb();
  const r = await db.query<{ c: number }>("SELECT count(*)::int AS c FROM admins");
  if (Number(r.rows[0]?.c ?? 0) === 0) redirect("/admin/setup");
  return (
    <AdminAuthShell eyebrow="Admin access" title="Forgot your password?" subtitle="Enter your admin email and we'll send a one-time reset link (valid for 30 minutes).">
      <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
        <AdminForgotForm />
      </Suspense>
    </AdminAuthShell>
  );
}
