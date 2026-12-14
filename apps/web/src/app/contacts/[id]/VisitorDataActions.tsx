"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@answel/ui";
import { Download, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { downloadJson } from "@/lib/downloadJson";
import { useVisitorDataConvex } from "../hooks/useVisitorDataConvex";

/** GDPR access and erasure requests for one visitor (#60). */
export function VisitorDataActions({
  visitorId,
  canExport,
  canDelete,
}: {
  visitorId: Id<"visitors">;
  canExport: boolean;
  canDelete: boolean;
}): React.JSX.Element | null {
  const router = useRouter();
  const [exportRequested, setExportRequested] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { exportedData, deleteVisitorData } = useVisitorDataConvex(visitorId, exportRequested);

  useEffect(() => {
    if (exportRequested && exportedData) {
      downloadJson(`contact-${visitorId}.json`, exportedData);
      setExportRequested(false);
    }
  }, [exportRequested, exportedData, visitorId]);

  if (!canExport && !canDelete) {
    return null;
  }

  const handleDelete = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      await deleteVisitorData({ visitorId });
      router.push("/contacts");
    } catch {
      setError("The deletion failed. Try again.");
      setIsDeleting(false);
    }
  };

  return (
    <Card className="terminal-card space-y-3 p-5" data-testid="visitor-data-panel">
      <div>
        <h2 className="label-mono text-muted-foreground">Personal data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Answer an access or erasure request from this contact.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canExport ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExportRequested(true)}
            disabled={exportRequested}
            data-testid="visitor-data-export"
          >
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {exportRequested ? "Preparing..." : "Export data (JSON)"}
          </Button>
        ) : null}
        {canDelete ? (
          <Button
            variant="outline"
            size="sm"
            className="text-status-error hover:text-status-error"
            onClick={() => setIsConfirmOpen(true)}
            disabled={isDeleting}
            data-testid="visitor-data-delete"
          >
            <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
            {isDeleting ? "Deleting..." : "Delete contact and data"}
          </Button>
        ) : null}
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this contact&apos;s data?</DialogTitle>
            <DialogDescription>
              The contact, their conversations, messages, tickets, files and activity are deleted
              for good. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={isDeleting}
              onClick={() => {
                setIsConfirmOpen(false);
                void handleDelete();
              }}
              data-testid="visitor-data-delete-confirm"
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
