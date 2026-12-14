"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../lib/utils";

/** Copies text to the clipboard and exposes a short-lived `copied` flag. */
export function useCopyToClipboard(resetMs = 2000) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const copy = React.useCallback(
    async (value: string) => {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        return false;
      }
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), resetMs);
      return true;
    },
    [resetMs]
  );

  return { copied, copy };
}

export interface SnippetProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onCopy"> {
  /** One command, or several lines copied together. */
  text: string | string[];
  /** Show a `$ ` prompt before each line. Defaults to true. */
  prompt?: boolean;
  /** Accessible label of the copy button. */
  copyLabel?: string;
  /** Called after a successful copy. */
  onCopy?: (value: string) => void;
}

/** Copyable mono command or code bar. */
const Snippet = React.forwardRef<HTMLDivElement, SnippetProps>(
  ({ text, prompt = true, copyLabel = "Copy to clipboard", onCopy, className, ...props }, ref) => {
    const lines = Array.isArray(text) ? text : [text];
    const value = lines.join("\n");
    const { copied, copy } = useCopyToClipboard();

    return (
      <div
        ref={ref}
        className={cn(
          "flex items-start gap-3 rounded-lg border border-border bg-surface py-2.5 pl-4 pr-2 font-mono text-[13px] leading-6 text-foreground",
          className
        )}
        {...props}
      >
        <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre">
          {lines.map((line, index) => (
            <code key={index} className="block">
              {prompt ? (
                <span aria-hidden="true" className="select-none text-muted-foreground">
                  ${" "}
                </span>
              ) : null}
              {line}
            </code>
          ))}
        </pre>
        <button
          type="button"
          onClick={async () => {
            if (await copy(value)) onCopy?.(value);
          }}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-status-open" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="sr-only">{copied ? "Copied" : copyLabel}</span>
        </button>
      </div>
    );
  }
);
Snippet.displayName = "Snippet";

export { Snippet };
