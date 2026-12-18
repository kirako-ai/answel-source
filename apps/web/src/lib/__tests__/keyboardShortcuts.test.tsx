import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SUPPORT_WIDGET_HOST_ID,
  formatShortcutKeys,
  isEditableTarget,
  isEventInsideWidget,
  isMacPlatform,
  matchShortcut,
  useKeyboardShortcuts,
  type ShortcutDefinition,
} from "../keyboardShortcuts";

type Id = "next" | "search" | "close" | "help" | "send";

const SHORTCUTS: readonly ShortcutDefinition<Id>[] = [
  { id: "next", keys: ["j", "ArrowDown"], description: "Next" },
  { id: "search", keys: ["k"], mod: true, description: "Search" },
  { id: "close", keys: ["Escape"], allowInFields: true, description: "Close" },
  { id: "help", keys: ["?"], description: "Help" },
  { id: "send", keys: ["Enter"], displayOnly: true, description: "Send" },
];

function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

function field(tag: "input" | "textarea" | "select" | "div"): HTMLElement {
  const element = document.createElement(tag);
  if (tag === "div") {
    element.setAttribute("contenteditable", "true");
  }
  document.body.appendChild(element);
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("matchShortcut", () => {
  it("matches any of a shortcut's keys", () => {
    expect(matchShortcut(new KeyboardEvent("keydown", { key: "j" }), SHORTCUTS)?.id).toBe("next");
    expect(matchShortcut(new KeyboardEvent("keydown", { key: "ArrowDown" }), SHORTCUTS)?.id).toBe(
      "next"
    );
    expect(matchShortcut(new KeyboardEvent("keydown", { key: "x" }), SHORTCUTS)).toBeNull();
  });

  it("needs the modifier exactly when the shortcut declares one", () => {
    expect(matchShortcut(new KeyboardEvent("keydown", { key: "k" }), SHORTCUTS)).toBeNull();
    expect(
      matchShortcut(new KeyboardEvent("keydown", { key: "k", metaKey: true }), SHORTCUTS)?.id
    ).toBe("search");
    expect(
      matchShortcut(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }), SHORTCUTS)?.id
    ).toBe("search");
    expect(
      matchShortcut(new KeyboardEvent("keydown", { key: "j", ctrlKey: true }), SHORTCUTS)
    ).toBeNull();
    expect(
      matchShortcut(new KeyboardEvent("keydown", { key: "j", altKey: true }), SHORTCUTS)
    ).toBeNull();
  });

  it("ignores keys typed in fields, except modifier and field-safe shortcuts", () => {
    for (const tag of ["input", "textarea", "select", "div"] as const) {
      const target = field(tag);
      const event = (init: KeyboardEventInit) => {
        const keyboardEvent = new KeyboardEvent("keydown", init);
        Object.defineProperty(keyboardEvent, "target", { value: target });
        return keyboardEvent;
      };
      expect(isEditableTarget(target)).toBe(true);
      expect(matchShortcut(event({ key: "j" }), SHORTCUTS)).toBeNull();
      expect(matchShortcut(event({ key: "?" }), SHORTCUTS)).toBeNull();
      expect(matchShortcut(event({ key: "k", metaKey: true }), SHORTCUTS)?.id).toBe("search");
      expect(matchShortcut(event({ key: "Escape" }), SHORTCUTS)?.id).toBe("close");
    }
  });

  it("never binds a display-only shortcut", () => {
    expect(matchShortcut(new KeyboardEvent("keydown", { key: "Enter" }), SHORTCUTS)).toBeNull();
  });

  it("ignores all shortcuts originating inside the support widget shadow host", () => {
    const host = document.createElement("div");
    host.id = SUPPORT_WIDGET_HOST_ID;
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: "open" });
    const textarea = document.createElement("textarea");
    shadow.appendChild(textarea);

    for (const init of [
      { key: "j" },
      { key: "?" },
      { key: "k", metaKey: true },
      { key: "Escape" },
    ]) {
      const keyboardEvent = new KeyboardEvent("keydown", { ...init, bubbles: true, composed: true });
      Object.defineProperty(keyboardEvent, "target", { value: host });
      Object.defineProperty(keyboardEvent, "composedPath", {
        value: () => [textarea, shadow, host, document.body, document, window],
      });
      expect(isEventInsideWidget(keyboardEvent)).toBe(true);
      expect(matchShortcut(keyboardEvent, SHORTCUTS)).toBeNull();
    }
  });
});

describe("formatShortcutKeys", () => {
  it("shows the platform's modifier and readable key names", () => {
    expect(formatShortcutKeys(SHORTCUTS[1], "⌘")).toEqual([["⌘", "K"]]);
    expect(formatShortcutKeys(SHORTCUTS[1], "Ctrl")).toEqual([["Ctrl", "K"]]);
    expect(formatShortcutKeys(SHORTCUTS[0], "⌘")).toEqual([["J"], ["↓"]]);
    expect(formatShortcutKeys(SHORTCUTS[2], "⌘")).toEqual([["Esc"]]);
    expect(formatShortcutKeys({ keys: ["Enter"], displayModifier: "Shift" }, "Ctrl")).toEqual([
      ["Shift", "Enter"],
    ]);
  });

  it("detects macOS", () => {
    vi.stubGlobal("navigator", { platform: "MacIntel" });
    expect(isMacPlatform()).toBe(true);
    vi.stubGlobal("navigator", { platform: "Win32" });
    expect(isMacPlatform()).toBe(false);
  });
});

describe("useKeyboardShortcuts", () => {
  it("runs the handler and stops the key's default behaviour", () => {
    const next = vi.fn();
    renderHook(() => useKeyboardShortcuts(SHORTCUTS, { next }));

    const event = press("j");
    expect(next).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it("does nothing for keys typed in a field", () => {
    const next = vi.fn();
    const help = vi.fn();
    renderHook(() => useKeyboardShortcuts(SHORTCUTS, { next, help }));

    const textarea = field("textarea");
    const event = press("j", {}, textarea);
    press("?", {}, textarea);
    expect(next).not.toHaveBeenCalled();
    expect(help).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("lets a modifier shortcut and Escape through from a field", () => {
    const search = vi.fn();
    const close = vi.fn();
    renderHook(() => useKeyboardShortcuts(SHORTCUTS, { search, close }));

    const input = field("input");
    press("k", { metaKey: true }, input);
    press("Escape", {}, input);
    expect(search).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("keeps the default behaviour when a handler returns false", () => {
    renderHook(() => useKeyboardShortcuts(SHORTCUTS, { close: () => false }));
    expect(press("Escape").defaultPrevented).toBe(false);
  });

  it("uses the latest handlers and stops when disabled or unmounted", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = renderHook(
      ({ handler, enabled }) => useKeyboardShortcuts(SHORTCUTS, { next: handler }, { enabled }),
      { initialProps: { handler: first, enabled: true } }
    );

    rerender({ handler: second, enabled: true });
    press("j");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    rerender({ handler: second, enabled: false });
    press("j");
    expect(second).toHaveBeenCalledTimes(1);

    rerender({ handler: second, enabled: true });
    unmount();
    press("j");
    expect(second).toHaveBeenCalledTimes(1);
  });
});
