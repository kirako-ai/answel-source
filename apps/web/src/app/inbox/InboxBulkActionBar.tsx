"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, RotateCcw, Tag, UserRound, X } from "lucide-react";
import { Alert, Button } from "@answel/ui";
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

const actionButtonClassName = "h-7 gap-1 px-2.5 text-xs";
const menuClassName =
  "absolute left-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border-strong bg-popover py-1";
const menuItemClassName =
  "block w-full truncate px-3 py-1.5 text-left text-xs transition-colors hover:bg-surface-2 disabled:opacity-50";

const MAX_TAG_NAME_LENGTH = 50;

/** Actions on the selected conversations (#186, #478): assign, close, reopen, tag. */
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
  const [newTagName, setNewTagName] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) {
      setNewTagName("");
      return;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpenMenu(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [openMenu]);

  if (selectedCount === 0) {
    return feedback ? (
      <div className="border-b border-border/70 p-2">
        <Alert
          role="status"
          variant={feedback.tone === "error" ? "destructive" : "success"}
          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
          data-testid="inbox-bulk-feedback"
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={onDismissFeedback}
            aria-label="Dismiss"
            className="rounded-sm p-0.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Alert>
      </div>
    ) : null;
  }

  const tooMany = selectedCount > MAX_BULK_SELECTION;
  const disabled = isRunning || tooMany;
  const act = (action: InboxBulkAction) => {
    setOpenMenu(null);
    setNewTagName("");
    onAction(action);
  };
  const handleCreateTagSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newTagName.trim();
    if (!trimmed || disabled) {
      return;
    }
    act({ type: "createAndAddTag", name: trimmed });
  };

  return (
    <div
      ref={containerRef}
      className="space-y-1 border-b border-border/70 bg-surface/40 px-4 py-2"
      data-testid="inbox-bulk-bar"
    >
      <div className="relative flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs font-medium" data-testid="inbox-bulk-count">
          {selectedCount} selected
        </span>
        <div className="relative">
          <Button
            type="button"
            variant="outline"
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
          </Button>
          {openMenu === "assign" && (
            <div
              role="menu"
              className={`${menuClassName} w-52`}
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
        <Button
          type="button"
          variant="outline"
          className={actionButtonClassName}
          disabled={disabled}
          onClick={() => act({ type: "status", status: "closed" })}
          data-testid="inbox-bulk-close"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Close
        </Button>
        <Button
          type="button"
          variant="outline"
          className={actionButtonClassName}
          disabled={disabled}
          onClick={() => act({ type: "status", status: "open" })}
          data-testid="inbox-bulk-reopen"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reopen
        </Button>
        <Button
          type="button"
          variant="outline"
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
        </Button>
        {openMenu === "tag" && (
          <div
            role="menu"
            className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-border-strong bg-popover shadow-md"
            data-testid="inbox-bulk-tag-menu"
          >
            <div className="max-h-52 overflow-y-auto py-1">
              {tags === undefined ? (
                <p className="px-3 py-1.5 text-xs text-muted-foreground">Loading tags...</p>
              ) : tags.length === 0 ? (
                <p
                  className="px-3 py-1.5 text-xs text-muted-foreground"
                  data-testid="inbox-bulk-tag-empty"
                >
                  No tags yet.
                </p>
              ) : (
                tags.map((tag) => (
                  <div key={tag._id} className="flex items-center gap-1 px-1">
                    <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate px-2 text-xs">
                      {tag.color ? (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                      ) : null}
                      <span className="truncate">{tag.name}</span>
                    </span>
                    <button
                      type="button"
                      role="menuitem"
                      aria-label={`Add ${tag.name}`}
                      className="shrink-0 rounded-sm px-2 py-1 text-xs hover:bg-surface-2"
                      onClick={() => act({ type: "addTag", tagId: tag._id })}
                      data-testid={`inbox-bulk-add-tag-${tag._id}`}
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      aria-label={`Remove ${tag.name}`}
                      className="shrink-0 rounded-sm px-2 py-1 text-xs hover:bg-surface-2"
                      onClick={() => act({ type: "removeTag", tagId: tag._id })}
                      data-testid={`inbox-bulk-remove-tag-${tag._id}`}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={handleCreateTagSubmit}
              className="flex items-center gap-1.5 border-t border-border/70 p-2"
              data-testid="inbox-bulk-create-tag-form"
            >
              <input
                type="text"
                value={newTagName}
                onChange={(event) => setNewTagName(event.target.value)}
                placeholder="New tag..."
                aria-label="New tag name"
                maxLength={MAX_TAG_NAME_LENGTH}
                disabled={disabled}
                className="h-7 min-w-0 flex-1 rounded-md border border-border-strong/70 bg-canvas/60 px-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="inbox-bulk-new-tag-input"
              />
              <Button
                type="submit"
                variant="outline"
                className="h-7 shrink-0 whitespace-nowrap px-2 text-xs"
                disabled={disabled || !newTagName.trim()}
                data-testid="inbox-bulk-create-tag"
              >
                Create &amp; add
              </Button>
            </form>
          </div>
        )}
        <Button
          type="button"
          variant="ghost"
          className="ml-auto h-7 px-2 text-xs text-muted-foreground"
          onClick={onClearSelection}
          data-testid="inbox-bulk-clear"
        >
          Clear selection
        </Button>
      </div>
      {tooMany && (
        <p className="text-xs text-status-error">
          Select at most {MAX_BULK_SELECTION} conversations at once.
        </p>
      )}
      {isRunning && <p className="text-xs text-muted-foreground">Updating...</p>}
      {feedback && !isRunning && (
        <p
          role="status"
          className={`text-xs ${feedback.tone === "error" ? "text-status-error" : "text-status-open"}`}
          data-testid="inbox-bulk-feedback"
        >
          {feedback.message}
        </p>
      )}
    </div>
  );
}
