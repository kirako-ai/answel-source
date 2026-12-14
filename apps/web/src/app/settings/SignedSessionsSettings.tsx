"use client";

import { Badge, SettingGroup, SettingRow } from "@answel/ui";
import { KeyRound } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import { useSignedSessionsSettingsConvex } from "./hooks/useSettingsSectionsConvex";

const SESSION_LIFETIME_OPTIONS = [
  { value: 1 * 60 * 60 * 1000, label: "1 hour" },
  { value: 4 * 60 * 60 * 1000, label: "4 hours" },
  { value: 12 * 60 * 60 * 1000, label: "12 hours" },
  { value: 24 * 60 * 60 * 1000, label: "24 hours (default)" },
  { value: 3 * 24 * 60 * 60 * 1000, label: "3 days" },
  { value: 7 * 24 * 60 * 60 * 1000, label: "7 days" },
];

export function SignedSessionsSettings({
  workspaceId,
}: {
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const { settings, updateSettings } = useSignedSessionsSettingsConvex(workspaceId);

  const handleLifetimeChange = async (sessionLifetimeMs: number) => {
    try {
      await updateSettings({ workspaceId, sessionLifetimeMs });
    } catch (error) {
      console.error("Failed to update session lifetime:", error);
    }
  };

  return (
    <SettingGroup
      headingLevel={3}
      icon={<KeyRound />}
      title="Signed Widget Sessions"
      description="All widget visitors authenticate via the signed session boot flow."
      badge={
        <Badge variant="open" dotColor="open">
          Always on
        </Badge>
      }
    >
      <SettingRow
        label="Session Lifetime"
        htmlFor="signed-session-lifetime"
        description="Sessions are automatically refreshed before expiry. Shorter lifetimes are more secure."
      >
        <NativeSelect
          id="signed-session-lifetime"
          value={settings?.sessionLifetimeMs ?? 24 * 60 * 60 * 1000}
          onChange={(event) => handleLifetimeChange(Number(event.target.value))}
          aria-describedby="signed-session-lifetime-description"
          wrapperClassName="w-full sm:w-48"
        >
          {SESSION_LIFETIME_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </SettingRow>
    </SettingGroup>
  );
}
