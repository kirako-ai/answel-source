"use client";

import { Bell, Clock, Filter, GitBranch, Mail, MessageSquare, Tag } from "lucide-react";
import type { BlockType } from "./seriesEditorTypes";

export const SERIES_BLOCK_TYPES: BlockType[] = [
  "rule",
  "wait",
  "email",
  "push",
  "chat",
  "post",
  "carousel",
  "tag",
];

export function getSeriesBlockIcon(type: BlockType): React.JSX.Element {
  switch (type) {
    case "rule":
      return <Filter className="h-4 w-4" />;
    case "wait":
      return <Clock className="h-4 w-4" />;
    case "email":
      return <Mail className="h-4 w-4" />;
    case "push":
      return <Bell className="h-4 w-4" />;
    case "chat":
      return <MessageSquare className="h-4 w-4" />;
    case "post":
      return <MessageSquare className="h-4 w-4" />;
    case "carousel":
      return <GitBranch className="h-4 w-4" />;
    case "tag":
      return <Tag className="h-4 w-4" />;
    default: {
      const _exhaustive: never = type;
      void _exhaustive;
      return <MessageSquare className="h-4 w-4" />;
    }
  }
}

export function getSeriesBlockColor(type: BlockType): string {
  switch (type) {
    case "rule":
      return "bg-status-ai/10 border-status-ai/30 text-foreground";
    case "wait":
      return "bg-status-snoozed/10 border-status-snoozed/30 text-foreground";
    case "email":
      return "bg-primary/10 border-primary/30 text-foreground";
    case "push":
      return "bg-status-open/10 border-status-open/30 text-foreground";
    case "chat":
      return "bg-status-ai/10 border-status-ai/30 text-foreground";
    case "post":
      return "bg-surface-2 border-border-strong text-foreground";
    case "carousel":
      return "bg-surface-2 border-border-strong text-foreground";
    case "tag":
      return "bg-status-snoozed/10 border-status-snoozed/30 text-foreground";
    default: {
      const _exhaustive: never = type;
      void _exhaustive;
      return "bg-surface border-border text-foreground";
    }
  }
}
