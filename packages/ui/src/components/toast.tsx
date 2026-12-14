"use client";

import { useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "../lib/utils";

type ToastVariant = "success" | "error" | "info" | "warning";

interface ToastItem {
  id: number;
  variant: ToastVariant;
  title: string;
  description?: string;
}

const AUTO_DISMISS_MS = 4500;
const MAX_VISIBLE = 4;

let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ToastItem[] {
  return toasts;
}

const EMPTY_TOASTS: ToastItem[] = [];

function getServerSnapshot(): ToastItem[] {
  return EMPTY_TOASTS;
}

function dismiss(id: number): void {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  if (toasts.some((item) => item.id === id)) {
    toasts = toasts.filter((item) => item.id !== id);
    emit();
  }
}

function push(variant: ToastVariant, title: string, description?: string): number {
  const id = nextId++;
  toasts = [...toasts, { id, variant, title, description }].slice(-MAX_VISIBLE);
  // Drop timers of toasts that were pushed out by the cap.
  for (const [timerId, timer] of timers) {
    if (!toasts.some((item) => item.id === timerId)) {
      clearTimeout(timer);
      timers.delete(timerId);
    }
  }
  timers.set(
    id,
    setTimeout(() => dismiss(id), AUTO_DISMISS_MS)
  );
  emit();
  return id;
}

/** Fire a toast from anywhere (event handlers, async callbacks). Needs `<Toaster />` mounted. */
export const toast = {
  success: (title: string, description?: string) => push("success", title, description),
  error: (title: string, description?: string) => push("error", title, description),
  info: (title: string, description?: string) => push("info", title, description),
  warning: (title: string, description?: string) => push("warning", title, description),
  dismiss,
};

const DOT_CLASS: Record<ToastVariant, string> = {
  success: "glow-dot-open",
  error: "glow-dot-error",
  info: "glow-dot-ai",
  warning: "glow-dot-snoozed",
};

const LABEL: Record<ToastVariant, string> = {
  success: "Success",
  error: "Error",
  info: "Info",
  warning: "Warning",
};

export function Toaster(): React.JSX.Element {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const reduceMotion = useReducedMotion();

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
      aria-live="polite"
      aria-label="Notifications"
      data-testid="toaster"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <motion.div
            key={item.id}
            layout={!reduceMotion}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24, scale: 0.97 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.2, ease: [0.22, 1, 0.36, 1] }}
            role={item.variant === "error" ? "alert" : "status"}
            data-variant={item.variant}
            className={cn(
              "terminal-card pointer-events-auto relative flex items-start gap-3 rounded-xl py-3 pl-4 pr-3 text-sm text-foreground shadow-[var(--elevated-shadow)]"
            )}
          >
            <span className={cn("mt-1.5 shrink-0", DOT_CLASS[item.variant])} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="sr-only">{LABEL[item.variant]}</p>
              <p className="break-words font-medium leading-snug">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 break-words text-[13px] leading-snug text-muted-foreground">
                  {item.description}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="-mr-1 shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
