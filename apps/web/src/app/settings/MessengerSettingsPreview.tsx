"use client";

import { useState } from "react";
import { cn } from "@answel/ui";
import type { MessengerSettingsFormState } from "./messengerSettingsForm";

interface MessengerSettingsPreviewProps {
  formState: MessengerSettingsFormState;
}

type PreviewMode = "open" | "bubble";
type PageTone = "dark" | "light";

const VISITOR_SAMPLE = "Can you help me update my billing email?";
const ASSISTANT_SAMPLE = "Yes. Send the new address and I will update it.";

function readableOn(color: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return "#ffffff";
  const hex = match[1];
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.62 ? "#0a0a0a" : "#ffffff";
}

function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Value;
  options: Array<{ value: Value; label: string }>;
  onChange: (value: Value) => void;
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border border-border bg-surface-2/80 p-0.5"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-md px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
              selected
                ? "bg-surface text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function anchorStyle(formState: MessengerSettingsFormState): React.CSSProperties {
  return {
    bottom: formState.launcherBottomSpacing,
    [formState.launcherPosition]: formState.launcherSideSpacing,
  };
}

function ChatMark({ className }: { className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" />
    </svg>
  );
}

export function MessengerSettingsPreview({
  formState,
}: MessengerSettingsPreviewProps): React.JSX.Element {
  const [mode, setMode] = useState<PreviewMode>("open");
  const [page, setPage] = useState<PageTone>("light");
  const headerText = readableOn(formState.backgroundColor);
  const onPrimary = readableOn(formState.primaryColor);
  const darkPage = page === "dark";

  return (
    <section className="terminal-card overflow-hidden rounded-2xl" aria-label="Messenger preview">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <p className="label-mono text-muted-foreground">Live preview</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <SegmentedControl
            label="Preview mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: "open", label: "Open" },
              { value: "bubble", label: "Bubble" },
            ]}
          />
          <SegmentedControl
            label="Page backdrop"
            value={page}
            onChange={setPage}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
            ]}
          />
        </div>
      </div>

      <div
        className={cn("relative h-[440px] overflow-hidden", darkPage ? "text-white" : "text-zinc-700")}
        style={{
          backgroundColor: darkPage ? "#111113" : "#f3f4f6",
          backgroundImage: darkPage
            ? "radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px)"
            : "radial-gradient(rgba(0,0,0,0.14) 1px, transparent 1px)",
          backgroundSize: "14px 14px",
        }}
      >
        <div
          className={cn(
            "flex items-center gap-1.5 border-b px-3 py-2",
            darkPage ? "border-white/10" : "border-black/10"
          )}
          aria-hidden="true"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-40" />
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-40" />
          <span className="h-1.5 w-1.5 rounded-full bg-current opacity-40" />
          <span
            className={cn("ml-2 h-4 flex-1 rounded-md", darkPage ? "bg-white/10" : "bg-black/[0.06]")}
          />
        </div>
        <div className="space-y-2 px-4 py-4" aria-hidden="true">
          <div className={cn("h-2.5 w-28 rounded-full", darkPage ? "bg-white/25" : "bg-black/15")} />
          <div className={cn("h-2 w-44 rounded-full", darkPage ? "bg-white/10" : "bg-black/10")} />
          <div className={cn("h-2 w-36 rounded-full", darkPage ? "bg-white/10" : "bg-black/10")} />
        </div>

        {mode === "open" ? (
          <div
            className="absolute flex w-[min(17.5rem,calc(100%-1.25rem))] flex-col overflow-hidden rounded-2xl border border-black/10 bg-white text-zinc-900 shadow-2xl"
            style={{
              ...anchorStyle(formState),
              width: `min(17.5rem, calc(100% - ${formState.launcherSideSpacing + 12}px))`,
              maxHeight: `calc(100% - ${formState.launcherBottomSpacing + 12}px)`,
            }}
          >
            <div
              className="flex items-center gap-2 px-3 py-2.5"
              style={{ backgroundColor: formState.backgroundColor, color: headerText }}
            >
              {formState.logoPreview ? (
                <img
                  src={formState.logoPreview}
                  alt=""
                  className="h-7 w-7 shrink-0 rounded-md bg-white/20 object-contain"
                />
              ) : (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/15">
                  <ChatMark className="h-3.5 w-3.5" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold leading-tight">Messages</span>
                {formState.teamIntroduction ? (
                  <span className="block truncate text-[11px] leading-tight opacity-80">
                    {formState.teamIntroduction}
                  </span>
                ) : null}
              </span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-white px-3 py-3">
              <p className="max-w-[92%] rounded-2xl rounded-tl-md bg-zinc-100 px-2.5 py-1.5 text-[12px] leading-snug text-zinc-800">
                {formState.welcomeMessage.trim() || "Your welcome message"}
              </p>
              <div className="ml-auto max-w-[92%]">
                <p className="mb-1 text-right text-[10px] font-medium uppercase tracking-wide text-zinc-400">
                  Visitor
                </p>
                <p
                  className="rounded-2xl rounded-tr-md px-2.5 py-1.5 text-[12px] leading-snug"
                  style={{ backgroundColor: formState.primaryColor, color: onPrimary }}
                >
                  {VISITOR_SAMPLE}
                </p>
              </div>
              <div className="max-w-[92%]">
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-zinc-400">
                  Assistant
                </p>
                <p className="rounded-2xl rounded-tl-md bg-zinc-100 px-2.5 py-1.5 text-[12px] leading-snug text-zinc-800">
                  {ASSISTANT_SAMPLE}
                </p>
              </div>
            </div>

            <div className="border-t border-zinc-200 px-3 py-2 text-[11px] text-zinc-400">
              Write a message
            </div>
          </div>
        ) : formState.showLauncher ? (
          <div
            className="absolute flex h-12 w-12 items-center justify-center rounded-full shadow-lg"
            style={{
              ...anchorStyle(formState),
              backgroundColor: formState.primaryColor,
              color: onPrimary,
            }}
            role="img"
            aria-label="Launcher button"
          >
            <ChatMark className="h-6 w-6" />
          </div>
        ) : (
          <p
            className={cn(
              "absolute bottom-4 left-4 text-[11px]",
              darkPage ? "text-white/60" : "text-zinc-500"
            )}
          >
            Launcher hidden
          </p>
        )}
      </div>
    </section>
  );
}
