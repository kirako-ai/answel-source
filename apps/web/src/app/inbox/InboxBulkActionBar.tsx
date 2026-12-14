"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, RotateCcw, Tag, UserRound, X } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getAssigneeName, getAssignableMembers } from "./InboxAssignee";
import { MAX_BULK_SELECTION } from "./inboxBulkSelection";
import type { InboxBulkAction, InboxBulkFeedback } from "./hooks/useInboxBulkActions";
import type { InboxTag, InboxWorkspaceMember } from "./inboxRenderTypes";

type OpenMenu = "assign" | "tag" | null;

interface InboxBulkActionBarProps {
  selectedCount: number;
  members: InboxWorkspaceMember[] | undefined;
  tags: InboxTag[] | undefined;
  currentUserId: Id<"users"> | null;
  isRunning: boolean;
  feedback: InboxBulkFeedback | null;
  onAction: (action: InboxBulkAction) => void;
  onClearSelection: () => void;
  onDismissFeedback: () => void;
}

const actionButtonClassName =
  "inline-flex items-center gap-1 rounded-md border bg-background px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50";
const menuItemClassName =
  "block w-full truncate px-3 py-1.5 text-left text-xs hover:bg-muted disabled:opacity-50";

/** Actions on the selected conversations (#186): assign, close, reopen, tag. */
export function InboxBulkActionBar({
  selectedCount,
  members,
  tags,
  currentUserId,
  isRunning,
  feedback,
  onAction,
  onClearSelection,
  onDismissFeedback,
}: InboxBulkActionBarProps): React.JSX.Element | null {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) {
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [openMenu]);

  if (selectedCount === 0) {
    return feedback ? (
      <div
        role="status"
        className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
          feedback.tone === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"
        }`}
        data-testid="inbox-bulk-feedback"
      >
        <span>{feedback.message}</span>
        <button type="button" onClick={onDismissFeedback} aria-label="Dismiss">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    ) : null;
  }

  const tooMany = selectedCount > MAX_BULK_SELECTION;
  const disabled = isRunning || tooMany;
  const act = (action: InboxBulkAction) => {
    setOpenMenu(null);
    onAction(action);
  };

  return (
    <div
      ref={containerRef}
      className="space-y-1 border-b bg-muted/40 px-4 py-2"
      data-testid="inbox-bulk-bar"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium" data-testid="inbox-bulk-count">
          {selectedCount} selected
        </span>
        <div className="relative">
          <button
            type="button"
            className={actionButtonClassName}
            disabled={disabled}
            aria-haspopup="menu"
            aria-expanded={openMenu === "assign"}
            onClick={() => setOpenMenu((menu) => (menu === "assign" ? null : "assign"))}
            data-testid="inbox-bulk-assign"
          >
            <UserRound className="h-3.5 w-3.5" />
            Assign
            <ChevronDown className="h-3 w-3" />
          </button>
          {openMenu === "assign" && (
            <div
              role="menu"
              className="absolute left-0 z-20 mt-1 max-h-64 w-52 overflow-y-auto rounded-md border bg-background py-1 shadow-lg"
              data-testid="inbox-bulk-assign-menu"
            >
              {currentUserId && (
                <button
                  type="button"
                  role="menuitem"
                  className={menuItemClassName}
                  onClick={() => act({ type: "assign", agentId: currentUserId })}
                  data-testid="inbox-bulk-assign-me"
                >
                  Assign to me
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className={menuItemClassName}
                onClick={() => act({ type: "assign", agentId: null })}
                data-testid="inbox-bulk-unassign"
              >
                Unassign
              </button>
              {getAssignableMembers(members ?? [])
                .filter((member) => member.userId !== currentUserId)
                .map((member) => (
                  <button
                    key={member.userId}
                    type="button"
                    role="menuitem"
                    className={menuItemClassName}
                    onClick={() => act({ type: "assign", agentId: member.userId })}
                    data-testid={`inbox-bulk-assign-${member.userId}`}
                  >
                    {getAssigneeName(member)}
                  </button>
                ))}
            </div>
          )}
        </div>
        <button
          type="button"
          className={actionButtonClassName}
          disabled={disabled}
          onClick={() => act({ type: "status", status: "closed" })}
          data-testid="inbox-bulk-close"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Close
        </button>
        <button
          type="button"
          className={actionButtonClassName}
          disabled={disabled}
          onClick={() => act({ type: "status", status: "open" })}
          data-testid="inbox-bulk-reopen"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reopen
        </button>
        {tags && tags.length > 0 && (
          <div className="relative">
            <button
              type="button"
              className={actionButtonClassName}
              disabled={disabled}
              aria-haspopup="menu"
              aria-expanded={openMenu === "tag"}
              onClick={() => setOpenMenu((menu) => (menu === "tag" ? null : "tag"))}
              data-testid="inbox-bulk-tag"
            >
              <Tag className="h-3.5 w-3.5" />
              Tag
              <ChevronDown className="h-3 w-3" />
            </button>
            {openMenu === "tag" && (
              <div
                role="menu"
                className="absolute left-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto rounded-md border bg-background py-1 shadow-lg"
                data-testid="inbox-bulk-tag-menu"
              >
                {tags.map((tag) => (
                  <div key={tag._id} className="flex items-center gap-1 px-1">
                    <span className="flex-1 truncate px-2 text-xs">{tag.name}</span>
                    <button
                      type="button"
                      role="menuitem"
                      className="rounded px-2 py-1 text-xs hover:bg-muted"
                      onClick={() => act({ type: "addTag", tagId: tag._id })}
                      data-testid={`inbox-bulk-add-tag-${tag._id}`}
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="rounded px-2 py-1 text-xs hover:bg-muted"
                      onClick={() => act({ type: "removeTag", tagId: tag._id })}
                      data-testid={`inbox-bulk-remove-tag-${tag._id}`}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          className="ml-auto text-xs text-muted-foreground hover:underline"
          onClick={onClearSelection}
          data-testid="inbox-bulk-clear"
        >
          Clear selection
        </button>
      </div>
      {tooMany && (
        <p className="text-xs text-red-700">
          Select at most {MAX_BULK_SELECTION} conversations at once.
        </p>
      )}
      {isRunning && <p className="text-xs text-muted-foreground">Updating...</p>}
      {feedback && !isRunning && (
        <p
          role="status"
          className={`text-xs ${feedback.tone === "error" ? "text-red-700" : "text-green-700"}`}
          data-testid="inbox-bulk-feedback"
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
