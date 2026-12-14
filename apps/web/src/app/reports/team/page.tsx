"use client";

import { useState } from "react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { TeamPanel } from "../panels/TeamPanel";
import type { ReportPeriod } from "../reportFormat";

export default function TeamReportPage() {
  const [period, setPeriod] = useState<ReportPeriod>("30d");
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto">
        <TeamPanel period={period} onPeriodChange={setPeriod} variant="page" />
      </AppPageShell>
    </AppLayout>
  );
}
