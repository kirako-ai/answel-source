"use client";

import { X } from "lucide-react";
import { formatShortcutKeys, type ShortcutDefinition } from "@/lib/keyboardShortcuts";

interface InboxShortcutsOverlayProps {
  shortcuts: readonly ShortcutDefinition[];
  modifierKeyLabel: string;
  onClose: () => void;
}

/** The list of keyboard shortcuts, opened with ? (#181). */
export function InboxShortcutsOverlay({
  shortcuts,
  modifierKeyLabel,
  onClose,
}: InboxShortcutsOverlayProps): React.JSX.Element {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={onClose}
      data-testid="inbox-shortcuts-overlay"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inbox-shortcuts-title"
        className="w-full max-w-md rounded-xl border bg-background p-6 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="inbox-shortcuts-title" className="text-lg font-semibold">
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 hover:bg-muted"
            aria-label="Close keyboard shortcuts"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="mt-4 space-y-2">
          {shortcuts.map((shortcut) => (
            <li
              key={shortcut.id}
              className="flex items-center justify-between gap-4 text-sm"
              data-testid={`inbox-shortcut-${shortcut.id}`}
            >
              <span>{shortcut.description}</span>
              <span className="flex flex-shrink-0 items-center gap-1.5">
                {formatShortcutKeys(shortcut, modifierKeyLabel).map((combo, index) => (
                  <span key={combo.join("+")} className="flex items-center gap-1">
                    {index > 0 && <span className="text-xs text-muted-foreground">or</span>}
                    {combo.map((key) => (
                      <kbd
                        key={key}
                        className="min-w-[1.5rem] rounded border bg-muted px-1.5 py-0.5 text-center text-xs font-medium"
                      >
                        {key}
                      </kbd>
                    ))}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
