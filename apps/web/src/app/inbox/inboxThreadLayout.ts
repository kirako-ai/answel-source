import { useEffect, useState } from "react";

/**
 * Layout of the conversation pane, driven by its measured width rather than the viewport:
 * the same window can leave the thread 1100px or 450px depending on the sidebar and the list.
 */

/**
 * "full": labelled actions on one line.
 * "compact": one line, secondary actions as icons.
 * "tight": one line, secondary actions and panel toggles in a "..." menu.
 * "narrow" (phones): identity on one row, actions on a second row, a "..." menu.
 */
export type InboxThreadDensity = "full" | "compact" | "tight" | "narrow";

/** "inline": the contact panel is a column beside the thread. "overlay": a drawer over it. */
export type InboxContactPanelMode = "inline" | "overlay";

export const INBOX_CONTACT_PANEL_WIDTH = 256;
/** The contact column only sits beside the thread when the thread keeps a compact header. */
export const INBOX_CONTACT_INLINE_MIN_PANE_WIDTH = 820;
const FULL_MIN_WIDTH = 1200;
const COMPACT_MIN_WIDTH = 540;
const TIGHT_MIN_WIDTH = 400;
const ASSIGNEE_NAME_MIN_WIDTH = 860;
const DRAFT_LABEL_MIN_WIDTH = 640;

/** Header steps, from roomiest to tightest. The pane starts at the step its width allows. */
export interface InboxThreadStep {
  density: InboxThreadDensity;
  showAssigneeName: boolean;
}

export const INBOX_THREAD_STEPS: readonly InboxThreadStep[] = [
  { density: "full", showAssigneeName: true },
  { density: "compact", showAssigneeName: true },
  { density: "compact", showAssigneeName: false },
  { density: "tight", showAssigneeName: false },
  { density: "narrow", showAssigneeName: false },
];
export const INBOX_LAST_THREAD_STEP = INBOX_THREAD_STEPS.length - 1;

/**
 * Below this width the contact name and status are squeezed: the pane steps down once more.
 * Thresholds give a first guess; the measure corrects it when the content is wider.
 */
export const INBOX_MIN_IDENTITY_WIDTH = 160;

export interface InboxThreadLayout {
  contactPanelMode: InboxContactPanelMode;
  /** Index in INBOX_THREAD_STEPS that the measured width allows. */
  baseStep: number;
  /** Width left to the header and the composer, or null before the first measure. */
  mainWidth: number | null;
  showDraftLabel: boolean;
}

export function getInboxThreadLayout(args: {
  /** Measured width of the whole conversation pane (thread plus contact column), null if unknown. */
  paneWidth: number | null;
  isCompactViewport: boolean;
  /** The user's choice for the inline contact column. */
  contactPanelPreferred: boolean;
}): InboxThreadLayout {
  const { paneWidth, isCompactViewport, contactPanelPreferred } = args;
  // Before the first measure (server render, tests), keep the viewport-based layout
  if (paneWidth === null || paneWidth <= 0) {
    return {
      contactPanelMode: isCompactViewport ? "overlay" : "inline",
      baseStep: 0,
      mainWidth: null,
      showDraftLabel: true,
    };
  }

  const contactPanelMode: InboxContactPanelMode =
    paneWidth >= INBOX_CONTACT_INLINE_MIN_PANE_WIDTH ? "inline" : "overlay";
  const mainWidth =
    contactPanelMode === "inline" && contactPanelPreferred
      ? paneWidth - INBOX_CONTACT_PANEL_WIDTH
      : paneWidth;
  const baseStep =
    mainWidth >= FULL_MIN_WIDTH
      ? 0
      : mainWidth >= ASSIGNEE_NAME_MIN_WIDTH
        ? 1
        : mainWidth >= COMPACT_MIN_WIDTH
          ? 2
          : mainWidth >= TIGHT_MIN_WIDTH
            ? 3
            : 4;

  return {
    contactPanelMode,
    baseStep,
    mainWidth,
    showDraftLabel: mainWidth >= DRAFT_LABEL_MIN_WIDTH,
  };
}

/** Width of an element, updated on resize. Null until measured or without ResizeObserver. */
export function useElementWidth<T extends HTMLElement>(): [
  (node: T | null) => void,
  number | null,
] {
  const [node, setNode] = useState<T | null>(null);
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    if (!node || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setWidth(Math.round(entry.contentRect.width));
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [setNode, width];
}

const CONTACT_PANEL_STORAGE_KEY = "answel.inbox.contactPanel";

/** Whether the user keeps the inline contact column open (remembered in this browser). */
export function useContactPanelPreference(): [boolean, (open: boolean) => void] {
  const [preferred, setPreferred] = useState(true);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(CONTACT_PANEL_STORAGE_KEY) === "closed") {
        setPreferred(false);
      }
    } catch {
      // Storage blocked: keep the default
    }
  }, []);

  const update = (open: boolean) => {
    setPreferred(open);
    try {
      window.localStorage.setItem(CONTACT_PANEL_STORAGE_KEY, open ? "open" : "closed");
    } catch {
      // Storage blocked: the choice lasts for this page only
    }
  };

  return [preferred, update];
}
