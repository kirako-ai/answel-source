"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Keyboard shortcuts (#181). A page declares its shortcuts once, in a list that both binds the
 * keys (useKeyboardShortcuts) and feeds its help overlay (formatShortcutKeys).
 */
export interface ShortcutDefinition<Id extends string = string> {
  id: Id;
  /** `KeyboardEvent.key` values, any of which triggers the shortcut ("j", "ArrowDown", "?") */
  keys: readonly string[];
  /** Needs ⌘ on macOS, Ctrl elsewhere. Such a shortcut also works while typing in a field. */
  mod?: boolean;
  /** Also works while typing in a field (Escape) */
  allowInFields?: boolean;
  /** Listed in the help overlay only: a field handles the key itself (Enter in the composer) */
  displayOnly?: boolean;
  /** Extra modifier shown in the help overlay for a display-only shortcut ("Shift") */
  displayModifier?: "Shift";
  description: string;
}

/** Return false when the shortcut did nothing, so the key keeps its default behaviour. */
export type ShortcutHandler = (event: KeyboardEvent) => boolean | void;

export const SUPPORT_WIDGET_HOST_ID = "answel-widget";

/**
 * True when an event originated inside the support widget's shadow DOM host. Window/document
 * listeners see the host element as `event.target` because of shadow DOM retargeting, so checking
 * `composedPath()` and the host id prevents app shortcuts from firing while typing in the widget.
 */
export function isEventInsideWidget(
  event: Pick<Event, "target"> & { composedPath?: () => EventTarget[] }
): boolean {
  if (typeof Element === "undefined") {
    return false;
  }
  if (typeof event.composedPath === "function") {
    for (const node of event.composedPath()) {
      if (node instanceof Element && node.id === SUPPORT_WIDGET_HOST_ID) {
        return true;
      }
    }
  }
  return (
    event.target instanceof Element &&
    (event.target.id === SUPPORT_WIDGET_HOST_ID ||
      event.target.closest(`#${SUPPORT_WIDGET_HOST_ID}`) !== null)
  );
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName;
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }
  return (
    target.isContentEditable ||
    target.closest('[contenteditable=""], [contenteditable="true"]') !== null
  );
}

/** The shortcut an event triggers, if any. */
export function matchShortcut<Id extends string>(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "target" | "isComposing"> & {
    composedPath?: () => EventTarget[];
  },
  shortcuts: readonly ShortcutDefinition<Id>[]
): ShortcutDefinition<Id> | null {
  if (event.isComposing || event.altKey || isEventInsideWidget(event)) {
    return null;
  }
  const hasMod = event.metaKey || event.ctrlKey;
  const inField =
    isEditableTarget(event.target) ||
    (typeof event.composedPath === "function" &&
      event.composedPath().some((node) => isEditableTarget(node)));
  for (const shortcut of shortcuts) {
    if (shortcut.displayOnly || !shortcut.keys.includes(event.key)) {
      continue;
    }
    if (Boolean(shortcut.mod) !== hasMod) {
      continue;
    }
    if (inField && !shortcut.mod && !shortcut.allowInFields) {
      continue;
    }
    return shortcut;
  }
  return null;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** "⌘" on macOS, "Ctrl" elsewhere. Starts at "Ctrl" so the server render matches. */
export function useModifierKeyLabel(): string {
  const [label, setLabel] = useState("Ctrl");
  useEffect(() => {
    setLabel(isMacPlatform() ? "⌘" : "Ctrl");
  }, []);
  return label;
}

const KEY_LABELS: Record<string, string> = {
  ArrowDown: "↓",
  ArrowUp: "↑",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Enter: "Enter",
  " ": "Space",
};

/** Each way to trigger a shortcut, as the keys to press: [["⌘", "K"]], [["J"], ["↓"]]. */
export function formatShortcutKeys(
  shortcut: Pick<ShortcutDefinition, "keys" | "mod" | "displayModifier">,
  modifierLabel: string
): string[][] {
  return shortcut.keys.map((key) => {
    const label = KEY_LABELS[key] ?? (key.length === 1 ? key.toUpperCase() : key);
    const prefix = [
      ...(shortcut.mod ? [modifierLabel] : []),
      ...(shortcut.displayModifier ? [shortcut.displayModifier] : []),
    ];
    return [...prefix, label];
  });
}

/** Bind a list of shortcuts to their handlers while the component is mounted. */
export function useKeyboardShortcuts<Id extends string>(
  shortcuts: readonly ShortcutDefinition<Id>[],
  handlers: Partial<Record<Id, ShortcutHandler>>,
  options: { enabled?: boolean } = {}
): void {
  const enabled = options.enabled ?? true;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }
      const shortcut = matchShortcut(event, shortcuts);
      const handler = shortcut ? handlersRef.current[shortcut.id] : undefined;
      if (!handler) {
        return;
      }
      if (handler(event) !== false) {
        event.preventDefault();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [enabled, shortcuts]);
}
