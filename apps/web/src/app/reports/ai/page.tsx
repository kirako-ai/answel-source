"use client";

import { useState } from "react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { AiPanel } from "../panels/AiPanel";
import type { ReportPeriod } from "../reportFormat";

export default function AiReportPage() {
  const [period, setPeriod] = useState<ReportPeriod>("30d");
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto">
        <AiPanel period={period} onPeriodChange={setPeriod} variant="page" />
      </AppPageShell>
    </AppLayout>
  );
}
