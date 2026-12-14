"use client";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@answel/ui";

type ShortcutGroup = {
  title: string;
  shortcuts: Array<{ keys: string[]; label: string }>;
};

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Global",
    shortcuts: [
      { keys: ["⌘K"], label: "Command palette" },
      { keys: ["⌘B"], label: "Toggle sidebar" },
      { keys: ["?"], label: "Keyboard shortcuts" },
    ],
  },
  {
    title: "Navigation",
    shortcuts: [
      { keys: ["g", "i"], label: "Inbox" },
      { keys: ["g", "a"], label: "AI Agent" },
      { keys: ["g", "k"], label: "Knowledge" },
      { keys: ["g", "e"], label: "Engage" },
      { keys: ["g", "c"], label: "Contacts" },
      { keys: ["g", "r"], label: "Analytics" },
      { keys: ["g", "m"], label: "MCP & Apps" },
      { keys: ["g", "d"], label: "Developers" },
      { keys: ["g", "s"], label: "Settings" },
    ],
  },
  {
    title: "Inbox",
    shortcuts: [
      { keys: ["j", "/", "k"], label: "Next / previous conversation" },
      { keys: ["e"], label: "Resolve / close" },
      { keys: ["r"], label: "Reply" },
      { keys: ["n"], label: "Internal note" },
    ],
  },
];

interface GlobalShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GlobalShortcutsDialog({
  open,
  onOpenChange,
}: GlobalShortcutsDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0" data-testid="global-shortcuts-dialog">
        <div className="border-b border-border px-5 py-4">
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription className="mt-1">
            Move around answel without leaving the keyboard.
          </DialogDescription>
        </div>
        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-5 py-4">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} aria-label={group.title}>
              <p className="label-mono pb-2 text-muted-foreground">{group.title}</p>
              <ul className="space-y-1.5">
                {group.shortcuts.map((shortcut) => (
                  <li
                    key={shortcut.label}
                    className="flex items-center justify-between gap-4 text-sm text-foreground"
                  >
                    <span>{shortcut.label}</span>
                    <span className="flex items-center gap-1">
                      {shortcut.keys.map((key, index) =>
                        key === "/" ? (
                          <span key={index} className="text-xs text-muted-foreground">
                            /
                          </span>
                        ) : (
                          <span key={index} className="kbd-chip">
                            {key}
                          </span>
                        )
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
