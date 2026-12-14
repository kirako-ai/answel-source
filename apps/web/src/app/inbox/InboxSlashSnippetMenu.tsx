"use client";

import { cn } from "@answel/ui";
import type { InboxSnippet } from "./inboxRenderTypes";

export const SLASH_MENU_MAX_ITEMS = 6;

export interface SlashTrigger {
  /** Index of the "/" in the composer text. */
  start: number;
  /** Text typed after the "/". */
  query: string;
}

/** A trailing "/query": the slash starts the text or follows whitespace, with no space after it. */
export function getSlashTrigger(value: string): SlashTrigger | null {
  const match = /(^|\s)\/([^\s]*)$/.exec(value);
  if (!match) {
    return null;
  }
  const start = (match.index ?? 0) + match[1].length;
  return { start, query: match[2] };
}

export function filterSlashSnippets(
  snippets: InboxSnippet[] | undefined,
  query: string
): InboxSnippet[] {
  if (!snippets) {
    return [];
  }
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? snippets.filter(
        (snippet) =>
          snippet.name.toLowerCase().includes(needle) ||
          (snippet.shortcut ?? "").toLowerCase().includes(needle) ||
          snippet.content.toLowerCase().includes(needle)
      )
    : snippets;
  return matches.slice(0, SLASH_MENU_MAX_ITEMS);
}

/** The composer text with the "/query" trigger replaced by the snippet content. */
export function applySlashSnippet(
  value: string,
  trigger: SlashTrigger,
  snippet: InboxSnippet
): string {
  return `${value.slice(0, trigger.start)}${snippet.content}`;
}

interface InboxSlashSnippetMenuProps {
  snippets: InboxSnippet[];
  activeIndex: number;
  onSelect: (snippet: InboxSnippet) => void;
  onHover: (index: number) => void;
}

export function InboxSlashSnippetMenu({
  snippets,
  activeIndex,
  onSelect,
  onHover,
}: InboxSlashSnippetMenuProps): React.JSX.Element {
  return (
    <div
      className="absolute bottom-full left-5 right-5 z-20 mb-2 overflow-hidden rounded-xl border border-border-strong/70 bg-popover shadow-lg"
      data-testid="inbox-slash-menu"
    >
      <div className="flex items-center justify-between border-b border-border/70 px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
        <span>Snippets</span>
        <span>↑↓ navigate · ↵ insert · esc close</span>
      </div>
      <ul role="listbox" aria-label="Snippets" className="max-h-72 overflow-y-auto p-1">
        {snippets.map((snippet, index) => {
          const isActive = index === activeIndex;
          return (
            <li
              key={snippet._id}
              role="option"
              aria-selected={isActive}
              data-testid="inbox-slash-option"
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2",
                isActive ? "bg-surface-2" : "hover:bg-surface-2/60"
              )}
              // Keep the focus in the composer
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => onHover(index)}
              onClick={() => onSelect(snippet)}
            >
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {snippet.shortcut ? `/${snippet.shortcut}` : "/"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{snippet.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {snippet.content.replace(/\s+/g, " ")}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
