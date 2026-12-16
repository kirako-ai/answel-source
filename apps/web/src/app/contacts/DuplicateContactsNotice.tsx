"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  cn,
  toast,
} from "@answel/ui";
import { GitMerge, Users } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import type { DuplicateContactSummary } from "./hooks/useVisitorsConvex";

export interface DuplicateContactsNoticeProps {
  duplicates: DuplicateContactSummary[];
  targetLabel: string;
  canMerge: boolean;
  onMerge: (sourceVisitorId: Id<"visitors">) => Promise<void>;
  compact?: boolean;
}

function getDuplicateLabel(duplicate: DuplicateContactSummary): string {
  return duplicate.name?.trim() || duplicate.email;
}

/**
 * Compact notice shown when other contacts in the workspace share the same e-mail (#425).
 * Lets admins/owners manually merge a duplicate into the contact currently being viewed.
 */
export function DuplicateContactsNotice({
  duplicates,
  targetLabel,
  canMerge,
  onMerge,
  compact = false,
}: DuplicateContactsNoticeProps): React.JSX.Element | null {
  const [selectedDuplicate, setSelectedDuplicate] = useState<DuplicateContactSummary | null>(null);
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  if (duplicates.length === 0) {
    return null;
  }

  const handleConfirmMerge = async () => {
    if (!selectedDuplicate) {
      return;
    }
    setIsMerging(true);
    setMergeError(null);
    try {
      await onMerge(selectedDuplicate._id);
      toast.success("Contacts merged");
      setSelectedDuplicate(null);
    } catch {
      setMergeError("Failed to merge contacts. Please try again.");
    } finally {
      setIsMerging(false);
    }
  };

  const selectedLabel = selectedDuplicate ? getDuplicateLabel(selectedDuplicate) : "";

  return (
    <>
      <section
        className={cn(
          "terminal-card border-status-warning/40 bg-status-warning/5",
          compact ? "space-y-2 rounded-2xl p-3.5" : "space-y-2.5 rounded-xl p-4"
        )}
        data-testid="duplicate-contacts-notice"
      >
        <div className="flex items-center gap-1.5 text-status-warning">
          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p className="label-mono">
            {duplicates.length === 1 ? "Duplicate email" : "Duplicate emails"}
          </p>
        </div>
        <ul className="space-y-2">
          {duplicates.map((duplicate) => {
            const label = getDuplicateLabel(duplicate);
            return (
              <li
                key={duplicate._id}
                className={cn(
                  "flex gap-2",
                  compact
                    ? "flex-col items-start"
                    : "flex-wrap items-center justify-between gap-x-3 gap-y-2"
                )}
                data-testid={`duplicate-contact-item-${duplicate._id}`}
              >
                <p className="min-w-0 break-words text-xs leading-relaxed text-foreground">
                  Same email as{" "}
                  <Link
                    href={`/contacts/${duplicate._id}`}
                    className="font-medium underline decoration-border-strong underline-offset-2 hover:decoration-foreground"
                    data-testid={`duplicate-contact-link-${duplicate._id}`}
                  >
                    {label}
                  </Link>{" "}
                  <span className="font-mono text-[11px] text-muted-foreground">
                    (contact #{duplicate.readableId})
                  </span>
                </p>
                {canMerge ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={compact ? "h-7 px-2.5 text-xs" : "h-8 shrink-0"}
                    onClick={() => {
                      setMergeError(null);
                      setSelectedDuplicate(duplicate);
                    }}
                    data-testid={`duplicate-contact-merge-${duplicate._id}`}
                  >
                    <GitMerge className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Merge
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <Dialog
        open={selectedDuplicate !== null}
        onOpenChange={(open) => {
          if (!open && !isMerging) {
            setSelectedDuplicate(null);
            setMergeError(null);
          }
        }}
      >
        <DialogContent className="max-w-md" data-testid="duplicate-contact-merge-dialog">
          <DialogHeader>
            <DialogTitle>Merge contacts?</DialogTitle>
            <DialogDescription>
              All conversations, tickets, widget sessions, and events from{" "}
              <span className="font-medium text-foreground">{selectedLabel}</span>
              {selectedDuplicate ? (
                <span className="font-mono text-xs">
                  {" "}
                  (contact #{selectedDuplicate.readableId})
                </span>
              ) : null}{" "}
              will be moved to <span className="font-medium text-foreground">{targetLabel}</span>.
              Missing profile details will be filled in without overwriting verified data, and the
              other contact will be removed. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {mergeError ? (
            <Alert variant="destructive" data-testid="duplicate-contact-merge-error">
              <AlertDescription>{mergeError}</AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isMerging}
              onClick={() => {
                setSelectedDuplicate(null);
                setMergeError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isMerging}
              onClick={() => {
                void handleConfirmMerge();
              }}
              data-testid="duplicate-contact-merge-confirm"
            >
              {isMerging ? "Merging..." : "Merge contacts"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
