"use client";

import { AppLayout } from "@/components/AppLayout";
import { TicketsWorkspace } from "./TicketsWorkspace";

export default function TicketsPage(): React.JSX.Element {
  return (
    <AppLayout>
      <TicketsWorkspace />
    </AppLayout>
  );
}
