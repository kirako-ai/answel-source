export type AppConfirmInput =
  | string
  | {
      title?: string;
      message: string;
      confirmText?: string;
      cancelText?: string;
      destructive?: boolean;
    };

export function appConfirm(input: AppConfirmInput): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(false);
  }

  const options =
    typeof input === "string"
      ? {
          title: "Confirm Action",
          message: input,
          confirmText: "Confirm",
          cancelText: "Cancel",
          destructive: false,
        }
      : {
          title: input.title ?? "Confirm Action",
          message: input.message,
          confirmText: input.confirmText ?? "Confirm",
          cancelText: input.cancelText ?? "Cancel",
          destructive: input.destructive ?? false,
        };

  return new Promise<boolean>((resolve) => {
    const overlay = document.createElement("div");
    overlay.className =
      "fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm";

    const dialog = document.createElement("div");
    dialog.className =
      "terminal-card w-full max-w-md rounded-2xl border border-border bg-popover p-6 text-popover-foreground shadow-[var(--elevated-shadow)]";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", options.title);

    const title = document.createElement("h2");
    title.className = "mb-2 text-base font-semibold tracking-[-0.015em] text-foreground";
    title.textContent = options.title;

    const message = document.createElement("p");
    message.className = "text-sm leading-relaxed text-muted-foreground";
    message.textContent = options.message;

    const actions = document.createElement("div");
    actions.className = "mt-6 flex justify-end gap-2";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className =
      "inline-flex h-9 items-center justify-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:border-border-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
    cancelButton.textContent = options.cancelText;

    const confirmButton = document.createElement("button");
    confirmButton.type = "button";
    confirmButton.className = options.destructive
      ? "inline-flex h-9 items-center justify-center rounded-full bg-destructive px-4 text-sm font-medium text-destructive-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      : "inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
    confirmButton.textContent = options.confirmText;

    actions.append(cancelButton, confirmButton);
    dialog.append(title, message, actions);
    overlay.append(dialog);
    document.body.append(overlay);

    let settled = false;
    const settle = (value: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", handleKeyDown);
      overlay.remove();
      resolve(value);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        settle(false);
      } else if (event.key === "Enter") {
        event.preventDefault();
        settle(true);
      }
    };

    cancelButton.addEventListener("click", () => settle(false));
    confirmButton.addEventListener("click", () => settle(true));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        settle(false);
      }
    });
    document.addEventListener("keydown", handleKeyDown);

    cancelButton.focus();
  });
}
