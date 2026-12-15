"use client";

import { useEffect, useRef } from "react";
import { Button, cn } from "@answel/ui";
import { Check, ChevronDown, UserRound, UserX } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import type { InboxAssignee, InboxWorkspaceMember } from "./inboxRenderTypes";

type PersonLike = { name?: string | null; email?: string | null };

export function getAssigneeName(person: PersonLike): string {
  return person.name?.trim() || person.email?.trim() || "Former member";
}

import { getPersonInitials } from "@/lib/personIdentity";
/** "Alice Martin" gives "AM", "bob@example.com" gives "B". */
export function getAssigneeInitials(person: PersonLike): string {
  return getPersonInitials(person);
}

/** A read-only member (viewer) cannot reply, so is not offered as an assignee (#180). */
export function getAssignableMembers(members: InboxWorkspaceMember[]): InboxWorkspaceMember[] {
  return members.filter((member) => member.role !== "viewer");
}

export function AssigneeAvatar({
  assignee,
  className = "h-6 w-6 text-[10px]",
}: {
  assignee: InboxAssignee;
  className?: string;
}): React.JSX.Element {
  const name = getAssigneeName(assignee);
  if (assignee.image) {
    return (
      <img
        src={assignee.image}
        alt={name}
        title={`Assigned to ${name}`}
        className={`${className} flex-shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      title={`Assigned to ${name}`}
      aria-label={`Assigned to ${name}`}
      className={`${className} inline-flex flex-shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary`}
    >
      {getAssigneeInitials(assignee)}
    </span>
  );
}

interface InboxAssigneePickerProps {
  assignee: InboxAssignee | null;
  members: InboxWorkspaceMember[] | undefined;
  currentUserId: Id<"users"> | null;
  isOpen: boolean;
  isAssigning: boolean;
  onOpenChange: (open: boolean) => void;
  onAssign: (agentId: Id<"users"> | null) => void;
  /** False shows only the avatar (narrow header); the name stays for screen readers. */
  showName?: boolean;
}

/** Assign the open conversation to a teammate, to yourself, or to no one (#180). */
export function InboxAssigneePicker({
  assignee,
  members,
  currentUserId,
  isOpen,
  isAssigning,
  onOpenChange,
  onAssign,
  showName = true,
}: InboxAssigneePickerProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen, onOpenChange]);

  const choose = (agentId: Id<"users"> | null) => {
    onOpenChange(false);
    if ((assignee?._id ?? null) !== agentId) {
      onAssign(agentId);
    }
  };

  const itemClass =
    "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50";

  return (
    <div className="relative" ref={containerRef}>
      <Button
        variant="outline"
        size="sm"
        onClick={() => onOpenChange(!isOpen)}
        disabled={isAssigning}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        data-testid="inbox-assignee-button"
        title={`${assignee ? `Assigned to ${getAssigneeName(assignee)}` : "Unassigned"}. Assign conversation (I assigns it to you)`}
        className={cn("h-8 shrink-0 whitespace-nowrap", !showName && "w-8 px-0")}
      >
        {assignee ? (
          <>
            <AssigneeAvatar
              assignee={assignee}
              className={cn("h-5 w-5 text-[9px]", showName && "mr-1.5")}
            />
            <span className={showName ? "max-w-[120px] truncate" : "sr-only"}>
              {getAssigneeName(assignee)}
            </span>
          </>
        ) : (
          <>
            <UserRound className={cn("h-4 w-4", showName && "mr-1")} />
            <span className={showName ? undefined : "sr-only"}>Unassigned</span>
          </>
        )}
        {showName ? <ChevronDown className="ml-1 h-3.5 w-3.5 opacity-60" /> : null}
      </Button>
      {isOpen && (
        <div
          role="menu"
          aria-label="Assign conversation"
          data-testid="inbox-assignee-menu"
          className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border bg-background p-1 shadow-lg"
        >
          {currentUserId && assignee?._id !== currentUserId && (
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => choose(currentUserId)}
              data-testid="inbox-assign-to-me"
            >
              <UserRound className="h-4 w-4" />
              <span className="flex-1">Assign to me</span>
              <kbd className="rounded border px-1 text-[10px] text-muted-foreground">I</kbd>
            </button>
          )}
          {assignee && (
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => choose(null)}
              data-testid="inbox-unassign"
            >
              <UserX className="h-4 w-4" />
              Unassign
            </button>
          )}
          <div className="my-1 border-t" />
          <p className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Teammates
          </p>
          {members === undefined ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading...</p>
          ) : (
            <div className="max-h-64 overflow-y-auto">
              {getAssignableMembers(members).map((member) => (
                <button
                  key={member.userId}
                  type="button"
                  role="menuitem"
                  className={itemClass}
                  onClick={() => choose(member.userId)}
                  data-testid={`inbox-assignee-option-${member.userId}`}
                >
                  <AssigneeAvatar
                    assignee={{
                      _id: member.userId,
                      name: member.name ?? null,
                      email: member.email ?? null,
                      image: null,
                    }}
                    className="h-5 w-5 text-[9px]"
                  />
                  <span className="flex-1 truncate">
                    {getAssigneeName(member)}
                    {member.userId === currentUserId ? " (you)" : ""}
                  </span>
                  {assignee?._id === member.userId && <Check className="h-4 w-4" />}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
