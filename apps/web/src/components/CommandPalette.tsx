"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Bot,
  Code2,
  Copy,
  CornerDownLeft,
  Eye,
  FilePlus2,
  Inbox,
  Keyboard,
  KeyRound,
  Megaphone,
  Moon,
  Plug,
  Search,
  Settings,
  Ticket,
  UserRound,
  Wrench,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, cn, toast } from "@answel/ui";
import { useAuth } from "@/contexts/AuthContext";
import { toggleLightDarkTheme } from "./ThemeToggle";
import { useCommandPaletteSearchConvex } from "./hooks/useCommandPaletteSearchConvex";

type IconType = React.ComponentType<{ className?: string }>;

type PaletteItem = {
  id: string;
  label: string;
  group: "Navigation" | "Quick Actions" | "Contacts" | "Knowledge";
  icon: IconType;
  href?: string;
  run?: () => void;
  /** Chord shown as `G` + key, for the pillars. */
  chord?: string;
  keywords?: string;
};

const NAVIGATION_ITEMS: Array<Omit<PaletteItem, "group">> = [
  { id: "nav-inbox", label: "Inbox", href: "/inbox", icon: Inbox, chord: "I" },
  {
    id: "nav-tickets",
    label: "Inbox · Tickets",
    href: "/inbox?view=tickets",
    icon: Ticket,
    chord: "T",
  },
  { id: "nav-ai", label: "AI Agent", href: "/ai-agent", icon: Bot, chord: "A" },
  {
    id: "nav-ai-playground",
    label: "AI Agent · Playground",
    href: "/ai-agent?tab=playground",
    icon: Bot,
    keywords: "test try",
  },
  {
    id: "nav-ai-logs",
    label: "AI Agent · Logs",
    href: "/ai-agent?tab=logs",
    icon: Bot,
    keywords: "tool calls runs",
  },
  {
    id: "nav-knowledge",
    label: "Knowledge",
    href: "/knowledge",
    icon: BookOpen,
    chord: "K",
    keywords: "articles help center snippets",
  },
  {
    id: "nav-knowledge-internal",
    label: "Knowledge · Internal",
    href: "/knowledge/internal",
    icon: BookOpen,
  },
  {
    id: "nav-engage",
    label: "Engage",
    href: "/engage",
    icon: Megaphone,
    chord: "E",
    keywords: "outbound campaigns tours tooltips checklists surveys",
  },
  { id: "nav-contacts", label: "Contacts", href: "/contacts", icon: UserRound, chord: "C" },
  {
    id: "nav-segments",
    label: "Contacts · Segments",
    href: "/segments",
    icon: UserRound,
  },
  {
    id: "nav-analytics",
    label: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    chord: "R",
    keywords: "reports",
  },
  {
    id: "nav-mcp",
    label: "MCP & Apps",
    href: "/developers?tab=mcp",
    icon: Plug,
    chord: "M",
    keywords:
      "developers integrations claude chatgpt cursor vscode grok muse spark openbot openclaw hermes rerun deepseek kimi",
  },
  { id: "nav-developers", label: "Developers", href: "/developers", icon: Code2, chord: "D" },
  {
    id: "nav-api-keys",
    label: "Developers · API Keys",
    href: "/developers?tab=api-keys",
    icon: KeyRound,
  },
  {
    id: "nav-webhooks",
    label: "Developers · Webhooks",
    href: "/developers?tab=webhooks",
    icon: Code2,
  },
  { id: "nav-settings", label: "Settings", href: "/settings", icon: Settings, chord: "S" },
];

/** `g` + key chords, Linear style. */
const CHORD_ROUTES: Record<string, string> = {
  i: "/inbox",
  t: "/inbox?view=tickets",
  a: "/ai-agent",
  k: "/knowledge",
  e: "/engage",
  c: "/contacts",
  r: "/analytics",
  m: "/developers?tab=mcp",
  d: "/developers",
  s: "/settings",
};

const CHORD_TIMEOUT_MS = 1200;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** Substring first, then in-order fuzzy match. Lower score is better; null is no match. */
function scoreItem(item: PaletteItem, query: string): number | null {
  if (!query) {
    return 0;
  }
  const haystack = `${item.label} ${item.keywords ?? ""}`.toLowerCase();
  const index = haystack.indexOf(query);
  if (index !== -1) {
    return index;
  }
  let cursor = 0;
  for (const char of query) {
    const found = haystack.indexOf(char, cursor);
    if (found === -1) {
      return null;
    }
    cursor = found + 1;
  }
  return 100 + cursor;
}

/** Label positions to highlight for a query: the substring if any, else the fuzzy letters. */
function matchIndices(label: string, query: string): Set<number> {
  if (!query) {
    return new Set();
  }
  const lower = label.toLowerCase();
  const index = lower.indexOf(query);
  if (index !== -1) {
    return new Set(Array.from({ length: query.length }, (_, offset) => index + offset));
  }
  const hits: number[] = [];
  let cursor = 0;
  for (const char of query) {
    if (char === " ") {
      continue;
    }
    const found = lower.indexOf(char, cursor);
    if (found === -1) {
      // The match came from the keywords, not the label.
      return new Set();
    }
    hits.push(found);
    cursor = found + 1;
  }
  return new Set(hits);
}

function HighlightedLabel({ label, query }: { label: string; query: string }): React.JSX.Element {
  const hits = matchIndices(label, query);
  if (hits.size === 0) {
    return <>{label}</>;
  }
  const segments: Array<{ text: string; hit: boolean }> = [];
  for (let index = 0; index < label.length; index += 1) {
    const hit = hits.has(index);
    const last = segments[segments.length - 1];
    if (last && last.hit === hit) {
      last.text += label[index];
    } else {
      segments.push({ text: label[index], hit });
    }
  }
  return (
    <>
      {segments.map((segment, index) =>
        segment.hit ? (
          <span
            key={index}
            className="text-foreground underline decoration-primary/70 decoration-[1.5px] underline-offset-[3px]"
          >
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        )
      )}
    </>
  );
}

const LIVE_RESULT_LIMIT = 5;

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenShortcuts?: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onOpenShortcuts,
}: CommandPaletteProps): React.JSX.Element {
  const router = useRouter();
  const { activeWorkspace } = useAuth();
  const activeWorkspaceId = activeWorkspace?._id;
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const quickActions = useMemo<PaletteItem[]>(
    () => [
      {
        id: "action-new-ticket",
        label: "Create new ticket",
        href: "/inbox?view=tickets",
        icon: Ticket,
        group: "Quick Actions",
        keywords: "new add support request",
      },
      {
        id: "action-new-article",
        label: "Create new article",
        href: "/articles?create=article",
        icon: FilePlus2,
        group: "Quick Actions",
        keywords: "new add help center write",
      },
      {
        id: "action-ai-playground",
        label: "Open AI Playground",
        href: "/ai-agent?tab=playground",
        icon: Bot,
        group: "Quick Actions",
        keywords: "test try ai agent",
      },
      {
        id: "action-widget-preview",
        label: "Live Widget Preview",
        href: "/widget-preview",
        icon: Eye,
        group: "Quick Actions",
        keywords: "messenger test try",
      },
      {
        id: "action-copy-workspace-id",
        label: "Copy Workspace ID",
        run: () => {
          if (!activeWorkspaceId) {
            toast.error("No active workspace");
            return;
          }
          navigator.clipboard
            .writeText(activeWorkspaceId)
            .then(() => toast.success("Workspace ID copied"))
            .catch(() => toast.error("Could not copy the Workspace ID"));
        },
        icon: Copy,
        group: "Quick Actions",
        keywords: "id identifier clipboard sdk",
      },
      {
        id: "action-theme",
        label: "Toggle light / dark theme",
        run: () => {
          toggleLightDarkTheme();
          toast.info("Theme updated");
        },
        icon: Moon,
        group: "Quick Actions",
        keywords: "appearance mode dark light",
      },
      {
        id: "action-install",
        label: "Install Widget & SDKs",
        href: "/developers?tab=install",
        icon: Wrench,
        group: "Quick Actions",
        keywords: "setup snippet onboarding",
      },
      {
        id: "action-api-keys",
        label: "Manage API Keys",
        href: "/developers?tab=api-keys",
        icon: KeyRound,
        group: "Quick Actions",
      },
      ...(onOpenShortcuts
        ? [
            {
              id: "action-shortcuts",
              label: "Keyboard shortcuts (?)",
              run: onOpenShortcuts,
              icon: Keyboard,
              group: "Quick Actions" as const,
              keywords: "keys hotkeys help",
            },
          ]
        : []),
    ],
    [activeWorkspaceId, onOpenShortcuts]
  );

  const normalizedQuery = query.trim().toLowerCase();
  const { contactsResult, articles } = useCommandPaletteSearchConvex(
    activeWorkspaceId,
    open,
    query.trim()
  );

  const liveItems = useMemo<PaletteItem[]>(() => {
    if (!normalizedQuery) {
      return [];
    }
    const contactItems: PaletteItem[] = (
      contactsResult?.status === "ok" ? contactsResult.visitors : []
    )
      .slice(0, LIVE_RESULT_LIMIT)
      .map((visitor) => ({
        id: `contact-${visitor._id}`,
        label: visitor.name || visitor.email || visitor.readableId || "Anonymous visitor",
        href: `/contacts/${visitor._id}`,
        icon: UserRound,
        group: "Contacts" as const,
      }));
    const articleItems: PaletteItem[] = (articles ?? [])
      .filter((article) => article.title.toLowerCase().includes(normalizedQuery))
      .slice(0, LIVE_RESULT_LIMIT)
      .map((article) => ({
        id: `article-${article._id}`,
        label: article.title,
        href: `/articles/${article._id}`,
        icon: BookOpen,
        group: "Knowledge" as const,
      }));
    return [...contactItems, ...articleItems];
  }, [articles, contactsResult, normalizedQuery]);

  const allItems = useMemo<PaletteItem[]>(
    () => [
      ...quickActions,
      ...NAVIGATION_ITEMS.map((item) => ({ ...item, group: "Navigation" as const })),
    ],
    [quickActions]
  );

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const scored = allItems
      .map((item, order) => ({ item, order, score: scoreItem(item, normalized) }))
      .filter(
        (entry): entry is { item: PaletteItem; order: number; score: number } =>
          entry.score !== null
      );
    if (normalized) {
      scored.sort((a, b) => a.score - b.score || a.order - b.order);
    }
    return [...liveItems, ...scored.map((entry) => entry.item)];
  }, [allItems, liveItems, query]);

  const groups = useMemo(() => {
    const ordered: Array<{ name: PaletteItem["group"]; items: PaletteItem[] }> = [];
    for (const item of results) {
      const group = ordered.find((entry) => entry.name === item.group);
      if (group) {
        group.items.push(item);
      } else {
        ordered.push({ name: item.group, items: [item] });
      }
    }
    return ordered;
  }, [results]);
  // Flat order follows the rendered groups so arrow keys match what is shown.
  const flatResults = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const runItem = useCallback(
    (item: PaletteItem) => {
      onOpenChange(false);
      if (item.run) {
        item.run();
      } else if (item.href) {
        router.push(item.href);
      }
    },
    [onOpenChange, router]
  );

  // Global ⌘K / Ctrl+K and `g` + key chords.
  useEffect(() => {
    let chordPending = false;
    let chordTimer: ReturnType<typeof setTimeout> | undefined;
    const resetChord = () => {
      chordPending = false;
      if (chordTimer) {
        clearTimeout(chordTimer);
        chordTimer = undefined;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && key === "k") {
        event.preventDefault();
        resetChord();
        onOpenChange(!openRef.current);
        return;
      }

      if (
        openRef.current ||
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableTarget(event.target)
      ) {
        resetChord();
        return;
      }

      if (chordPending) {
        const route = CHORD_ROUTES[key];
        resetChord();
        if (route) {
          event.preventDefault();
          router.push(route);
        }
        return;
      }

      if (key === "g" && !event.shiftKey) {
        chordPending = true;
        chordTimer = setTimeout(resetChord, CHORD_TIMEOUT_MS);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      resetChord();
    };
  }, [onOpenChange, router]);

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatResults.length > 0) {
        setActiveIndex((index) => (index + 1) % flatResults.length);
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatResults.length > 0) {
        setActiveIndex((index) => (index - 1 + flatResults.length) % flatResults.length);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = flatResults[activeIndex];
      if (item) {
        runItem(item);
      }
    }
    // Escape is handled by the Dialog.
  };

  const activeItem = flatResults[activeIndex];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideClose
        className="top-[14vh] max-w-xl translate-y-0 gap-0 overflow-hidden rounded-xl border-border bg-popover p-0 shadow-[var(--elevated-shadow)]"
        data-testid="command-palette"
      >
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">
          Search pages, contacts, articles and actions. Use the arrow keys to move and Enter to open.
        </DialogDescription>
        <div className="terminal-ambient-beam flex items-center gap-3 border-b border-border px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search pages, contacts, articles..."
            className="h-[52px] flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={activeItem ? `command-palette-${activeItem.id}` : undefined}
            aria-autocomplete="list"
            data-testid="command-palette-input"
          />
          <span className="kbd-chip">esc</span>
        </div>

        <div
          ref={listRef}
          id="command-palette-list"
          role="listbox"
          aria-label="Results"
          className="max-h-[min(60vh,420px)] overflow-y-auto p-1.5"
        >
          {flatResults.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground">
                <Search className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="text-sm text-muted-foreground">
                No results for &quot;{query.trim()}&quot;
              </p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.name} role="group" aria-label={group.name} className="pb-1">
                <p className="label-mono px-2.5 pb-1.5 pt-2.5 text-muted-foreground">
                  {group.name}
                </p>
                {group.items.map((item) => {
                  const index = flatResults.indexOf(item);
                  const isActive = index === activeIndex;
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.id}
                      id={`command-palette-${item.id}`}
                      role="option"
                      aria-selected={isActive}
                      data-index={index}
                      onMouseMove={() => {
                        if (!isActive) setActiveIndex(index);
                      }}
                      onClick={() => runItem(item)}
                      className={cn(
                        "relative flex cursor-pointer items-center gap-3 rounded-lg border px-2 py-1.5 text-sm transition-[background-color,border-color,color] duration-100 motion-reduce:transition-none",
                        isActive
                          ? "border-border/80 bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]"
                          : "border-transparent text-muted-foreground"
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-primary shadow-[var(--glow-tab)]"
                        />
                      )}
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors duration-100",
                          isActive
                            ? "border-border-strong/80 bg-surface text-foreground"
                            : "border-border/70 bg-surface/60 text-muted-foreground"
                        )}
                        aria-hidden="true"
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="flex-1 truncate">
                        <HighlightedLabel label={item.label} query={normalizedQuery} />
                      </span>
                      {item.chord ? (
                        <span className="flex items-center gap-1" aria-hidden="true">
                          <span className="kbd-chip">G</span>
                          <span className="kbd-chip">{item.chord}</span>
                        </span>
                      ) : isActive ? (
                        <CornerDownLeft
                          className="h-3.5 w-3.5 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-border bg-surface/60 px-4 py-2 font-mono text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="flex items-center gap-1">
              <span className="kbd-chip">↑</span>
              <span className="kbd-chip">↓</span>
            </span>
            navigate
          </span>
          <span className="flex items-center gap-1.5">
            <span className="kbd-chip">↵</span>
            open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="kbd-chip">esc</span>
            close
          </span>
          <span className="ml-auto tabular-nums" aria-live="polite">
            {flatResults.length} {flatResults.length === 1 ? "result" : "results"}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
