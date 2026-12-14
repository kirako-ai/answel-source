"use client";

import { X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@answel/ui";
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        hideClose
        className="max-w-md"
        data-testid="inbox-shortcuts-overlay"
        aria-describedby="inbox-shortcuts-description"
      >
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription id="inbox-shortcuts-description">
            Work through the inbox without leaving the keyboard.
          </DialogDescription>
        </DialogHeader>
        <DialogClose
          aria-label="Close keyboard shortcuts"
          className="absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </DialogClose>
        <ul className="space-y-2.5">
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
                      <kbd key={key} className="kbd-chip">
                        {key}
                      </kbd>
                    ))}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
