"use client";

import { useState } from "react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { HelpCenterPanel } from "../panels/HelpCenterPanel";
import type { ReportPeriod } from "../reportFormat";

export default function HelpCenterReportPage() {
  const [period, setPeriod] = useState<ReportPeriod>("30d");
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto">
        <HelpCenterPanel period={period} onPeriodChange={setPeriod} variant="page" />
      </AppPageShell>
    </AppLayout>
  );
}
