"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Id } from "@answel/convex/dataModel";
import { getInboxSearchDateFrom } from "@answel/types";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";
import {
  EMPTY_INBOX_SEARCH_FILTERS,
  type InboxSearchFilters,
  type InboxSearchResult,
  type InboxTag,
} from "../inboxRenderTypes";

/** Inbox search (#185): the search text, its filters and the results that replace the list. */

type InboxSearchArgs = {
  workspaceId: Id<"workspaces">;
  text?: string;
  status?: "open" | "closed" | "snoozed";
  assignee?: "me" | "unassigned" | Id<"users">;
  channel?: "chat" | "email";
  tagId?: Id<"tags">;
  lastMessageFrom?: number;
};

const INBOX_SEARCH_QUERY_REF = webQueryRef<InboxSearchArgs, InboxSearchResult>(
  "inboxSearch:search"
);
const TAGS_LIST_QUERY_REF = webQueryRef<{ workspaceId: Id<"workspaces"> }, InboxTag[]>("tags:list");

const SEARCH_DEBOUNCE_MS = 250;

export function countActiveSearchFilters(filters: InboxSearchFilters): number {
  return (Object.keys(filters) as Array<keyof InboxSearchFilters>).filter(
    (key) => filters[key] !== EMPTY_INBOX_SEARCH_FILTERS[key]
  ).length;
}

/** The query arguments for a search, or null when there is nothing to search. */
export function buildInboxSearchArgs(
  workspaceId: Id<"workspaces">,
  text: string,
  filters: InboxSearchFilters,
  lastMessageFrom: number | undefined
): InboxSearchArgs | null {
  const trimmed = text.trim();
  if (!trimmed && countActiveSearchFilters(filters) === 0) {
    return null;
  }
  return {
    workspaceId,
    ...(trimmed ? { text: trimmed } : {}),
    ...(filters.status !== "any" ? { status: filters.status } : {}),
    ...(filters.assignee !== "any" ? { assignee: filters.assignee } : {}),
    ...(filters.channel !== "any" ? { channel: filters.channel } : {}),
    ...(filters.tagId !== "any" ? { tagId: filters.tagId } : {}),
    ...(lastMessageFrom !== undefined ? { lastMessageFrom } : {}),
  };
}

export function useInboxSearch(workspaceId: Id<"workspaces"> | null | undefined) {
  const [text, setText] = useState("");
  const [debouncedText, setDebouncedText] = useState("");
  const [filters, setFilters] = useState<InboxSearchFilters>(EMPTY_INBOX_SEARCH_FILTERS);

  useEffect(() => {
    const timeoutId = setTimeout(() => setDebouncedText(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeoutId);
  }, [text]);

  // Taken when the preset is picked, so the query arguments stay stable
  const lastMessageFrom = useMemo(
    () => getInboxSearchDateFrom(filters.datePreset, Date.now()),
    [filters.datePreset]
  );

  const searchArgs = workspaceId
    ? buildInboxSearchArgs(workspaceId, debouncedText, filters, lastMessageFrom)
    : null;
  const isSearching = text.trim().length > 0 || countActiveSearchFilters(filters) > 0;

  const results = useWebQuery(INBOX_SEARCH_QUERY_REF, searchArgs ?? "skip");
  const tags = useWebQuery(TAGS_LIST_QUERY_REF, workspaceId ? { workspaceId } : "skip");

  // Keep the previous results on screen while the next ones load, so typing does not flicker
  const lastResultsRef = useRef<InboxSearchResult | undefined>(undefined);
  if (!isSearching) {
    lastResultsRef.current = undefined;
  } else if (searchArgs && results !== undefined) {
    lastResultsRef.current = results;
  }

  return {
    text,
    setText,
    filters,
    setFilters,
    clear: () => {
      setText("");
      setDebouncedText("");
      setFilters(EMPTY_INBOX_SEARCH_FILTERS);
    },
    isSearching,
    // Undefined while the first results load
    results: isSearching ? lastResultsRef.current : undefined,
    tags,
  };
}
