"use client";

import { useState, type RefObject } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Button, Input } from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { INBOX_SEARCH_DATE_PRESETS, splitHighlightedText } from "@answel/types";
import { getAssigneeName } from "./InboxAssignee";
import { countActiveSearchFilters } from "./hooks/useInboxSearch";
import type { InboxSearchFilters, InboxTag, InboxWorkspaceMember } from "./inboxRenderTypes";

/** Text with the words that match the search highlighted (#185). */
export function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: readonly string[];
}): React.JSX.Element {
  return (
    <>
      {splitHighlightedText(text, terms).map((segment, index) =>
        segment.match ? (
          <mark key={index} className="rounded-sm bg-primary/20 px-0.5 text-foreground">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        )
      )}
    </>
  );
}

interface InboxSearchBarProps {
  text: string;
  onTextChange: (text: string) => void;
  filters: InboxSearchFilters;
  onFiltersChange: (filters: InboxSearchFilters) => void;
  onClear: () => void;
  members: InboxWorkspaceMember[] | undefined;
  tags: InboxTag[] | undefined;
  currentUserId: Id<"users"> | null;
  inputRef: RefObject<HTMLInputElement | null>;
}

const selectClassName =
  "h-8 rounded-md border border-border-strong/70 bg-canvas/60 px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Search field at the top of the inbox list, with its filters (#185). Shortcut: /. */
export function InboxSearchBar({
  text,
  onTextChange,
  filters,
  onFiltersChange,
  onClear,
  members,
  tags,
  currentUserId,
  inputRef,
}: InboxSearchBarProps): React.JSX.Element {
  const activeFilterCount = countActiveSearchFilters(filters);
  const [showFilters, setShowFilters] = useState(false);
  const isFiltered = text.length > 0 || activeFilterCount > 0;
  const update = (patch: Partial<InboxSearchFilters>) => onFiltersChange({ ...filters, ...patch });
  const otherMembers = (members ?? []).filter((member) => member.userId !== currentUserId);

  return (
    <div className="space-y-2" data-testid="inbox-search">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={inputRef}
            type="search"
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onClear();
                event.currentTarget.blur();
              }
            }}
            placeholder="Search messages and contacts"
            aria-label="Search conversations"
            className="h-9 w-full pl-8 pr-8 text-sm"
            data-testid="inbox-search-input"
          />
          {isFiltered && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              data-testid="inbox-search-clear"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => setShowFilters((open) => !open)}
          aria-expanded={showFilters}
          aria-controls="inbox-search-filters"
          className={`h-9 gap-1.5 px-3 text-xs ${
            activeFilterCount > 0 ? "border-primary text-primary" : "text-muted-foreground"
          }`}
          data-testid="inbox-search-filters-toggle"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filters
          {activeFilterCount > 0 && <span>({activeFilterCount})</span>}
        </Button>
      </div>
      {showFilters && (
        <div
          id="inbox-search-filters"
          className="flex flex-wrap items-center gap-2"
          data-testid="inbox-search-filters"
        >
          <select
            aria-label="Status"
            value={filters.status}
            onChange={(event) =>
              update({ status: event.target.value as InboxSearchFilters["status"] })
            }
            className={selectClassName}
            data-testid="inbox-search-filter-status"
          >
            <option value="any">Any status</option>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="snoozed">Snoozed</option>
          </select>
          <select
            aria-label="Assignee"
            value={filters.assignee}
            onChange={(event) =>
              update({ assignee: event.target.value as InboxSearchFilters["assignee"] })
            }
            className={selectClassName}
            data-testid="inbox-search-filter-assignee"
          >
            <option value="any">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {otherMembers.map((member) => (
              <option key={member.userId} value={member.userId}>
                {getAssigneeName(member)}
              </option>
            ))}
          </select>
          <select
            aria-label="Channel"
            value={filters.channel}
            onChange={(event) =>
              update({ channel: event.target.value as InboxSearchFilters["channel"] })
            }
            className={selectClassName}
            data-testid="inbox-search-filter-channel"
          >
            <option value="any">All channels</option>
            <option value="chat">Chat</option>
            <option value="email">Email</option>
          </select>
          {tags && tags.length > 0 && (
            <select
              aria-label="Tag"
              value={filters.tagId}
              onChange={(event) =>
                update({ tagId: event.target.value as InboxSearchFilters["tagId"] })
              }
              className={selectClassName}
              data-testid="inbox-search-filter-tag"
            >
              <option value="any">Any tag</option>
              {tags.map((tag) => (
                <option key={tag._id} value={tag._id}>
                  {tag.name}
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="Last message"
            value={filters.datePreset}
            onChange={(event) =>
              update({ datePreset: event.target.value as InboxSearchFilters["datePreset"] })
            }
            className={selectClassName}
            data-testid="inbox-search-filter-date"
          >
            {INBOX_SEARCH_DATE_PRESETS.map((preset) => (
              <option key={preset.value} value={preset.value}>
                {preset.value === "any" ? "Any date" : preset.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
