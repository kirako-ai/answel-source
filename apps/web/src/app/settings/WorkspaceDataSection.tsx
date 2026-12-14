"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription, Button, Input, SettingGroup, SettingRow } from "@answel/ui";
import { Database, Download, TriangleAlert, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { appConfirm } from "@/lib/appConfirm";
import { downloadJson } from "@/lib/downloadJson";
import { useWorkspaceDataConvex, type WorkspaceExportStep } from "./hooks/useWorkspaceDataConvex";

/** Export of all the workspace's data and deletion of the workspace (#60). */
export function WorkspaceDataSection({
  workspaceId,
  workspaceName,
  isOwner,
}: {
  workspaceId: Id<"workspaces">;
  workspaceName: string;
  isOwner: boolean;
}): React.JSX.Element {
  const [step, setStep] = useState<WorkspaceExportStep | null>(null);
  const collected = useRef<Record<string, unknown[]>>({});
  const [confirmName, setConfirmName] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { exportPage, deleteWorkspace } = useWorkspaceDataConvex(workspaceId, step);

  useEffect(() => {
    if (!step || !exportPage) {
      return;
    }
    const rows = collected.current[exportPage.table] ?? [];
    collected.current[exportPage.table] = rows.concat(exportPage.rows);
    if (exportPage.nextTable === null) {
      downloadJson(`workspace-${workspaceId}.json`, {
        exportedAt: new Date().toISOString(),
        workspace: { id: workspaceId, name: workspaceName },
        tables: collected.current,
      });
      collected.current = {};
      setStep(null);
      return;
    }
    setStep({
      table: exportPage.nextTable,
      cursor: exportPage.nextTable === exportPage.table ? exportPage.continueCursor : null,
    });
    // `step` changes with every page, `exportPage` arrives once per step
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportPage]);

  const startExport = () => {
    collected.current = {};
    setStep({ cursor: null });
  };

  const handleDelete = async () => {
    const confirmed = await appConfirm({
      title: "Delete this workspace?",
      message:
        "All its conversations, contacts, content, settings and files are deleted for good, and the subscription is canceled. Members without another workspace lose their account. This cannot be undone.",
      confirmText: "Delete workspace",
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
    setIsDeleting(true);
    setError(null);
    try {
      await deleteWorkspace({ workspaceId, confirmName });
      window.location.assign("/");
    } catch {
      setError("The deletion failed. Check the workspace name and try again.");
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SettingGroup
        icon={<Database />}
        title="Workspace data"
        description="Your data stays yours: take a full copy at any time."
      >
        <SettingRow
          label="Export workspace data"
          description="Download contacts, conversations with their messages, tickets, content and settings as one JSON file."
        >
          <Button
            variant="outline"
            size="sm"
            onClick={startExport}
            disabled={step !== null}
            data-testid="workspace-data-export"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {step ? `Exporting ${step.table ?? ""}...` : "Export data (JSON)"}
          </Button>
        </SettingRow>
      </SettingGroup>

      {isOwner && (
        <SettingGroup
          icon={<TriangleAlert />}
          title="Delete workspace"
          description="Deletes every conversation, contact, file and setting for good, and cancels the subscription."
          className="border-status-error/30"
        >
          <div className="space-y-3 px-5 py-4">
            <label
              htmlFor="workspace-delete-confirm-name"
              className="block text-sm text-muted-foreground"
            >
              Type the workspace name, <strong className="text-foreground">{workspaceName}</strong>,
              to confirm.
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="workspace-delete-confirm-name"
                value={confirmName}
                onChange={(event) => setConfirmName(event.target.value)}
                placeholder={workspaceName}
                className="flex-1"
                autoComplete="off"
                data-testid="workspace-delete-confirm-name"
              />
              <Button
                variant="destructive"
                onClick={() => void handleDelete()}
                disabled={isDeleting || confirmName.trim() !== workspaceName.trim()}
                data-testid="workspace-delete"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleting ? "Deleting..." : "Delete workspace"}
              </Button>
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertDescription className="text-foreground">{error}</AlertDescription>
              </Alert>
            )}
          </div>
        </SettingGroup>
      )}
    </div>
  );
}
