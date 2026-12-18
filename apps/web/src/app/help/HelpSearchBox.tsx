"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { isEventInsideWidget } from "@/lib/keyboardShortcuts";

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

interface HelpSearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

/** Help center search field: "/" or Cmd/Ctrl+K focuses it from anywhere on the page. */
export function HelpSearchBox({
  value,
  onChange,
  placeholder = "Search for articles...",
}: HelpSearchBoxProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEventInsideWidget(event)) return;
      const isPaletteKey = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const isSlash =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTypingTarget(event.target);
      if (!isPaletteKey && !isSlash) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="relative mx-auto w-full max-w-xl">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
      />
      <input
        ref={inputRef}
        type="search"
        aria-label="Search articles"
        aria-keyshortcuts="/ Control+K Meta+K"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (value) onChange("");
            else inputRef.current?.blur();
          }
        }}
        className="h-12 w-full rounded-lg border border-border bg-background pl-12 pr-24 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:appearance-none"
      />
      {!value && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1"
        >
          <kbd className="kbd-chip">{isMac ? "⌘K" : "Ctrl K"}</kbd>
          <kbd className="kbd-chip">/</kbd>
        </span>
      )}
    </div>
  );
}
