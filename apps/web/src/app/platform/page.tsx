"use client";

import { Suspense } from "react";
import { AppLayout, AppPageShell } from "@/components/AppLayout";
import { PlatformContent } from "./PlatformContent";

export default function PlatformPage(): React.JSX.Element {
  return (
    <AppLayout>
      <AppPageShell className="h-full overflow-y-auto" data-testid="platform-shell">
        <div className="mx-auto w-full max-w-[1400px]">
          <Suspense fallback={null}>
            <PlatformContent />
          </Suspense>
        </div>
      </AppPageShell>
    </AppLayout>
  );
}
