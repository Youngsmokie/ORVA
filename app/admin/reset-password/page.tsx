import { Suspense } from "react";
import { AdminAuthShell } from "@/components/admin/AdminAuthShell";
import { AdminResetForm } from "@/components/admin/AdminAuthForms";

export const dynamic = "force-dynamic";

export default function AdminResetPage() {
  return (
    <AdminAuthShell eyebrow="Admin access" title="Choose a new password." subtitle="Your reset link works once and expires after 30 minutes.">
      <Suspense fallback={<div className="loading-block"><span className="spinner" /> Loading…</div>}>
        <AdminResetForm />
      </Suspense>
    </AdminAuthShell>
  );
}
