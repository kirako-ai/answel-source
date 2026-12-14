import { Bell, Flag, MessageSquare } from "lucide-react";
import type { OutboundMessageStatus, OutboundMessageType } from "@answel/types";

export const OUTBOUND_MESSAGE_TYPE_OPTIONS = [
  { value: "chat", label: "Chat" },
  { value: "post", label: "Post" },
  { value: "banner", label: "Banner" },
] as const satisfies ReadonlyArray<{ value: OutboundMessageType; label: string }>;

export const OUTBOUND_MESSAGE_STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
] as const satisfies ReadonlyArray<{ value: OutboundMessageStatus; label: string }>;

function assertNever(value: never, context: string): never {
  throw new Error(`Unhandled ${context}: ${String(value)}`);
}

export function getOutboundMessageStatusBadgeClass(status: OutboundMessageStatus): string {
  switch (status) {
    case "active":
      return "border border-status-open/30 bg-status-open/10 text-status-open";
    case "draft":
      return "border border-border bg-surface-2 text-muted-foreground";
    case "paused":
      return "border border-status-snoozed/30 bg-status-snoozed/10 text-status-snoozed";
    case "archived":
      return "border border-status-error/30 bg-status-error/10 text-status-error";
  }

  return assertNever(status, "outbound message status");
}

interface OutboundMessageTypeIconProps {
  type: OutboundMessageType;
  className?: string;
}

export function OutboundMessageTypeIcon({
  type,
  className = "h-4 w-4",
}: OutboundMessageTypeIconProps) {
  switch (type) {
    case "chat":
      return <MessageSquare className={className} />;
    case "post":
      return <Bell className={className} />;
    case "banner":
      return <Flag className={className} />;
  }

  return assertNever(type, "outbound message type");
}
