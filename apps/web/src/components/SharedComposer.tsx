"use client";

import {
  useEffect,
  useRef,
  type ChangeEvent,
  type ReactNode,
  type KeyboardEvent,
  type Ref,
} from "react";
import { Button, Textarea, cn } from "@answel/ui";
import { Send } from "lucide-react";

export type SharedComposerMode = "reply" | "note";

export interface SharedComposerProps {
  mode: SharedComposerMode;
  onModeChange: (mode: SharedComposerMode) => void;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** Cmd/Ctrl+Enter and the Send button are disabled when false. */
  canSubmit?: boolean;
  /** Disables the textarea (for example while files upload). */
  disabled?: boolean;
  isSubmitting?: boolean;
  replyPlaceholder?: string;
  notePlaceholder?: string;
  /** Right side of the tab bar (snippet picker, attach button...). */
  topRight?: ReactNode;
  /** Left side of the action bar (attachments, mention hint...). */
  helper?: ReactNode;
  /** Rendered between the textarea and the action bar (staged attachment chips). */
  attachments?: ReactNode;
  /** Absolutely positioned content above the textarea (mention picker). */
  overlay?: ReactNode;
  textareaRef?: Ref<HTMLTextAreaElement>;
  /** Runs before the built-in shortcut. Call `preventDefault()` to skip it. */
  onTextareaKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Fires with the change event after `onChange`, for caret-aware features such as @mentions. */
  onTextareaChange?: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  /** Extra props for the textarea (aria attributes, onSelect, onFocus...). */
  textareaProps?: Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    "value" | "onChange" | "onKeyDown" | "placeholder" | "disabled"
  > & { "data-testid"?: string };
  sendLabel?: string;
  /** Accessible name for the send button. Falls back to the visible label. */
  sendAriaLabel?: string;
  replyTabTestId?: string;
  noteTabTestId?: string;
  sendTestId?: string;
  className?: string;
  "data-testid"?: string;
}

const MAX_TEXTAREA_HEIGHT = 240;

/** Reply / internal note composer shared by the inbox and ticket pages (Terminal 2.0). */
export function SharedComposer({
  mode,
  onModeChange,
  value,
  onChange,
  onSubmit,
  canSubmit = true,
  disabled = false,
  isSubmitting = false,
  replyPlaceholder = "Reply to customer...",
  notePlaceholder = "Add an internal note...",
  topRight,
  helper,
  attachments,
  overlay,
  textareaRef,
  onTextareaKeyDown,
  onTextareaChange,
  textareaProps,
  sendLabel,
  sendAriaLabel,
  replyTabTestId = "composer-tab-reply",
  noteTabTestId = "composer-tab-note",
  sendTestId = "composer-send",
  className,
  "data-testid": testId,
}: SharedComposerProps): React.JSX.Element {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);
  const isNote = mode === "note";

  // Auto-grow up to MAX_TEXTAREA_HEIGHT.
  useEffect(() => {
    const element = innerRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`;
  }, [value]);

  const setRefs = (element: HTMLTextAreaElement | null) => {
    innerRef.current = element;
    if (typeof textareaRef === "function") {
      textareaRef(element);
    } else if (textareaRef) {
      (textareaRef as { current: HTMLTextAreaElement | null }).current = element;
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    onTextareaKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (canSubmit && !isSubmitting && !disabled) {
        onSubmit();
      }
    }
  };

  const tabClass = (active: boolean, noteTab = false) =>
    cn(
      "shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[13px] font-medium transition-colors",
      active
        ? noteTab
          ? "border-status-snoozed/50 bg-status-snoozed/10 text-status-snoozed"
          : "border-border-strong/70 bg-surface-2 text-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]"
        : "border-transparent text-muted-foreground hover:text-foreground"
    );

  return (
    <div
      data-testid={testId}
      data-mode={mode}
      className={cn(
        "rounded-2xl border bg-surface transition-[border-color,box-shadow]",
        isNote
          ? "border-dashed border-status-snoozed/60 bg-surface/80 focus-within:border-status-snoozed"
          : "border-border-strong/80 shadow-[inset_0_1px_0_rgb(255_255_255/0.07)] focus-within:border-primary/60 focus-within:shadow-[0_0_24px_-8px_rgb(92_225_230/0.35)]",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex shrink-0 items-center gap-1" role="tablist" aria-label="Composer mode">
          <button
            type="button"
            role="tab"
            aria-selected={!isNote}
            onClick={() => onModeChange("reply")}
            className={tabClass(!isNote)}
            data-testid={replyTabTestId}
          >
            Reply
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isNote}
            onClick={() => onModeChange("note")}
            className={tabClass(isNote, true)}
            data-testid={noteTabTestId}
          >
            Internal Note
          </button>
        </div>
        {topRight ? (
          <div className="flex min-w-0 items-center justify-end gap-1">{topRight}</div>
        ) : null}
      </div>

      <div className="relative px-2 pt-2">
        {overlay}
        <Textarea
          {...textareaProps}
          ref={setRefs}
          value={value}
          rows={2}
          disabled={disabled}
          placeholder={isNote ? notePlaceholder : replyPlaceholder}
          onChange={(event) => {
            onChange(event.target.value);
            onTextareaChange?.(event);
          }}
          onKeyDown={handleKeyDown}
          className="min-h-[56px] resize-none border-0 bg-transparent px-2 py-1.5 focus-visible:ring-0 focus-visible:ring-offset-0"
        />
      </div>

      {attachments ? <div className="px-4 pb-2">{attachments}</div> : null}

      <div
        data-composer-actions="true"
        className="flex items-center justify-between gap-3 px-4 pb-3 pt-1"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {helper}
          <span className="hidden font-mono sm:inline">⌘↵ to send</span>
        </div>
        <Button
          type="button"
          size="sm"
          className={cn(
            "rounded-full",
            !isNote &&
              canSubmit &&
              !disabled &&
              !isSubmitting &&
              "shadow-[0_0_16px_-2px_rgb(92_225_230/0.55)]"
          )}
          onClick={onSubmit}
          disabled={!canSubmit || disabled || isSubmitting}
          data-testid={sendTestId}
          aria-label={sendAriaLabel}
          title={sendAriaLabel}
        >
          <Send className="h-4 w-4" />
          {sendLabel ?? (isNote ? "Add note" : "Send")}
        </Button>
      </div>
    </div>
  );
}
