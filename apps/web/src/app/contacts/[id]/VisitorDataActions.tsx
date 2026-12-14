"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@answel/ui";
import { Download, Trash2 } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { appConfirm } from "@/lib/appConfirm";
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
    const confirmed = await appConfirm({
      title: "Delete this contact's data?",
      message:
        "The contact, their conversations, messages, tickets, files and activity are deleted for good. This cannot be undone.",
      confirmText: "Delete",
      destructive: true,
    });
    if (!confirmed) {
      return;
    }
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
    <Card className="p-5 space-y-3" data-testid="visitor-data-panel">
      <div>
        <h2 className="font-semibold">Personal data</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Answer an access or erasure request from this contact.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canExport && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExportRequested(true)}
            disabled={exportRequested}
            data-testid="visitor-data-export"
          >
            <Download className="h-4 w-4 mr-2" />
            {exportRequested ? "Preparing..." : "Export data (JSON)"}
          </Button>
        )}
        {canDelete && (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => void handleDelete()}
            disabled={isDeleting}
            data-testid="visitor-data-delete"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            {isDeleting ? "Deleting..." : "Delete contact and data"}
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Card>
  );
}
