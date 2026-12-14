"use client";

import { useState } from "react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { ConversationsPanel } from "../panels/ConversationsPanel";
import type { ReportPeriod } from "../reportFormat";

export default function ConversationsReportPage() {
  const [period, setPeriod] = useState<ReportPeriod>("30d");
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto">
        <ConversationsPanel period={period} onPeriodChange={setPeriod} variant="page" />
      </AppPageShell>
    </AppLayout>
  );
}
