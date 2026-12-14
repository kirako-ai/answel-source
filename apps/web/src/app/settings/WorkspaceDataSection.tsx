"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Card, Input } from "@answel/ui";
import { Download, Trash2 } from "lucide-react";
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
    <Card className="p-6 space-y-6">
      <div className="space-y-2">
        <h3 className="font-medium">Export workspace data</h3>
        <p className="text-sm text-muted-foreground">
          Download contacts, conversations with their messages, tickets, content and settings as one
          JSON file.
        </p>
        <Button
          variant="outline"
          onClick={startExport}
          disabled={step !== null}
          data-testid="workspace-data-export"
        >
          <Download className="h-4 w-4 mr-2" />
          {step ? `Exporting ${step.table ?? ""}...` : "Export data (JSON)"}
        </Button>
      </div>

      {isOwner && (
        <div className="space-y-2 border-t pt-6">
          <h3 className="font-medium text-destructive">Delete workspace</h3>
          <p className="text-sm text-muted-foreground">
            Type the workspace name, <strong>{workspaceName}</strong>, to confirm.
          </p>
          <div className="flex gap-2">
            <Input
              value={confirmName}
              onChange={(event) => setConfirmName(event.target.value)}
              placeholder={workspaceName}
              className="flex-1"
              data-testid="workspace-delete-confirm-name"
            />
            <Button
              variant="destructive"
              onClick={() => void handleDelete()}
              disabled={isDeleting || confirmName.trim() !== workspaceName.trim()}
              data-testid="workspace-delete"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              {isDeleting ? "Deleting..." : "Delete workspace"}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </Card>
  );
}
