"use client";

import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { AnalyticsWorkspace } from "./AnalyticsWorkspace";

export default function ReportsPage() {
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto" data-testid="reports-responsive-shell">
        <AnalyticsWorkspace headingAlias="Reports" />
      </AppPageShell>
    </AppLayout>
  );
}
