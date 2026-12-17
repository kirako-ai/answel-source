/**
 * Focus helpers for the widget window and its modals. The widget lives in a shadow root, so
 * `document.activeElement` is the shadow host whenever focus is inside it: these helpers look
 * through shadow roots.
 */

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/** The focused element, looking into open shadow roots. */
export function getDeepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}

/**
 * True when nothing meaningful has focus: the page body, or the shadow host after the focused
 * element inside it was removed (a screen that unmounted, a closed window).
 */
export function isFocusLost(): boolean {
  const active = getDeepActiveElement();
  return (
    !active ||
    active === document.body ||
    active === document.documentElement ||
    Boolean(active.shadowRoot)
  );
}

export function isFocusInside(container: Element | null): boolean {
  const active = getDeepActiveElement();
  return Boolean(container && active && container.contains(active));
}

/** Elements of `container` reachable with Tab, in document order. */
export function getFocusableElements(container: Element): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => !element.hidden && element.getAttribute("aria-hidden") !== "true"
  );
}

/**
 * Keeps Tab and Shift+Tab inside `container` (modal dialogs). Call it from a keydown handler;
 * it does nothing for other keys.
 */
export function trapTabKey(event: KeyboardEvent | React.KeyboardEvent, container: Element): void {
  if (event.key !== "Tab") return;
  const focusable = getFocusableElements(container);
  if (focusable.length === 0) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = getDeepActiveElement();
  const isInside = Boolean(active && container.contains(active));
  if (event.shiftKey && (!isInside || active === first || active === container)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (!isInside || active === last)) {
    event.preventDefault();
    first.focus();
  }
}
