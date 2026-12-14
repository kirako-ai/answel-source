"use client";

import {
  Alert,
  AlertDescription,
  AlertTitle,
  SettingGroup,
  SettingRow,
  buttonVariants,
} from "@answel/ui";
import { ArrowUpRight, History, Shield } from "lucide-react";
import { NativeSelect } from "@/app/ai-agent/NativeSelect";
import type { Id } from "@answel/convex/dataModel";
import { AuditLogViewer } from "./AuditLogViewer";
import { useSecuritySettingsSectionConvex } from "./hooks/useSettingsSectionsConvex";
import { SecurityIdentitySettingsCard } from "./SecurityIdentitySettingsCard";
import { SignedSessionsSettings } from "./SignedSessionsSettings";

export function SecuritySettingsSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { auditAccess, auditLogSettings, updateAuditSettings } =
    useSecuritySettingsSectionConvex(workspaceId);
  const isSecurityUnauthenticated = auditAccess?.status === "unauthenticated";
  const canManageSecurity = auditAccess?.status === "ok" ? auditAccess.canManageSecurity : false;

  if (!workspaceId) {
    return null;
  }

  if (auditAccess === undefined) {
    return (
      <SettingGroup
        icon={<Shield />}
        title="Security Settings"
        description="Loading security permissions..."
        data-testid="security-settings-loading"
      />
    );
  }

  if (isSecurityUnauthenticated) {
    return (
      <SettingGroup
        icon={<Shield />}
        title="Security Settings"
        data-testid="security-settings-unauthenticated"
      >
        <div className="px-5 py-4">
          <Alert>
            <AlertTitle>Sign in required</AlertTitle>
            <AlertDescription>Authenticate to manage security settings.</AlertDescription>
          </Alert>
        </div>
      </SettingGroup>
    );
  }

  if (!canManageSecurity) {
    return (
      <SettingGroup
        icon={<Shield />}
        title="Security Settings"
        data-testid="security-settings-denied"
      >
        <div className="px-5 py-4">
          <Alert variant="warning" role="status">
            <AlertTitle>Permission denied</AlertTitle>
            <AlertDescription>
              Your account does not have permission to manage security settings.
            </AlertDescription>
          </Alert>
        </div>
      </SettingGroup>
    );
  }

  const handleRetentionChange = async (retentionDays: number) => {
    try {
      await updateAuditSettings({ workspaceId, retentionDays });
    } catch (error) {
      console.error("Failed to update retention:", error);
    }
  };

  return (
    <div className="space-y-6">
      <SecurityIdentitySettingsCard workspaceId={workspaceId} />

      <SignedSessionsSettings workspaceId={workspaceId} />

      <SettingGroup
        headingLevel={3}
        icon={<History />}
        title="Audit Log Retention"
        description="How long to keep security audit logs"
      >
        <SettingRow
          label="Retention period"
          htmlFor="audit-log-retention"
          description="Older entries are deleted automatically."
        >
          <NativeSelect
            id="audit-log-retention"
            value={auditLogSettings?.retentionDays ?? 90}
            onChange={(event) => handleRetentionChange(Number(event.target.value))}
            aria-describedby="audit-log-retention-description"
            wrapperClassName="w-full sm:w-56"
          >
            <option value={30}>30 days</option>
            <option value={90}>90 days (recommended)</option>
            <option value={365}>365 days</option>
          </NativeSelect>
        </SettingRow>
        <SettingRow
          label="Full audit log"
          description="Investigate security events with advanced filtering and export in the dedicated viewer."
        >
          <a href="/audit-logs" className={buttonVariants({ variant: "outline", size: "sm" })}>
            View Full Audit Logs
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </SettingRow>
      </SettingGroup>

      <AuditLogViewer workspaceId={workspaceId} />
    </div>
  );
}
