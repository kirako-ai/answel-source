"use client";

import { Badge, PageHeader } from "@answel/ui";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { useAuth } from "@/contexts/AuthContext";
import { SegmentsWorkspace } from "./SegmentsWorkspace";
import { useSegmentsListConvex } from "./hooks/useSegmentsPageConvex";

function SegmentsContent(): React.JSX.Element {
  const { activeWorkspace } = useAuth();
  const { segments } = useSegmentsListConvex(activeWorkspace?._id);

  return (
    <AppPageShell className="h-full overflow-y-auto">
      <PageHeader
        eyebrow="SEGMENTS"
        title="Segments"
        description="Create reusable audience segments for targeting across features"
        badge={
          segments === undefined ? undefined : (
            <Badge variant="secondary" className="font-mono tabular-nums">
              {segments.length}
            </Badge>
          )
        }
      />
      <SegmentsWorkspace />
    </AppPageShell>
  );
}

export default function SegmentsPage(): React.JSX.Element {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="segments">
        <SegmentsContent />
      </PermissionGate>
    </AppLayout>
  );
}
