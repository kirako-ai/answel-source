"use client";

import { useState } from "react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { CsatPanel } from "../panels/CsatPanel";
import type { ReportPeriod } from "../reportFormat";

export default function CsatReportPage() {
  const [period, setPeriod] = useState<ReportPeriod>("30d");
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto">
        <CsatPanel period={period} onPeriodChange={setPeriod} variant="page" />
      </AppPageShell>
    </AppLayout>
  );
}
