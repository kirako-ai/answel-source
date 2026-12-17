"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PublicMessengerSettings } from "@answel/types";
import type { Id } from "@answel/convex/dataModel";
import { Skeleton } from "@answel/ui";
import { useBackend } from "@/contexts/BackendContext";
import {
  toMessengerPreviewSettings,
  type MessengerSettingsFormState,
} from "./messengerSettingsForm";

/*
 * The preview is the widget itself (#517), loaded in an iframe so that neither its styles nor its
 * global API touch this page. The widget runs in preview mode: it opens, shows the settings being
 * edited over the saved ones and starts no visitor session, so the preview creates no data.
 */

export const WIDGET_SCRIPT_URL =
  process.env.NEXT_PUBLIC_WIDGET_URL || "https://cdn.answel.com/widget.js";

// A desktop page: the widget switches to its mobile layout at 900 px and below.
const FRAME_MIN_WIDTH = 960;
// The open panel (560 px) above the largest bottom spacing (100 px).
const FRAME_HEIGHT = 700;
// The panel (380 px) beside the largest side spacing (100 px): a narrower card scales it down.
const VISIBLE_WIDTH = 480;
// The CDN loader fetches the widget runtime after its manifest: give it time.
const READY_TIMEOUT_MS = 15_000;
const READY_POLL_MS = 100;

type PreviewSettings = Partial<PublicMessengerSettings>;

type PreviewWidgetApi = {
  init: (config: {
    convexUrl: string;
    workspaceId: string;
    previewSettings: PreviewSettings;
  }) => void;
  updatePreviewSettings: (settings: PreviewSettings) => void;
};

type PreviewStatus = "loading" | "ready" | "unavailable";

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildPreviewDocument(scriptUrl: string): string {
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<style>html,body{margin:0;height:100%;background:#f4f4f5;}</style>",
    `</head><body><script src="${escapeAttribute(scriptUrl)}"></script></body></html>`,
  ].join("");
}

/** The widget API of the iframe, once its runtime (not the loader's queue) is there. */
function getPreviewWidgetApi(frame: HTMLIFrameElement | null): PreviewWidgetApi | null {
  const api = (frame?.contentWindow as { AnswelWidget?: Partial<PreviewWidgetApi> } | null)
    ?.AnswelWidget;
  if (api && typeof api.init === "function" && typeof api.updatePreviewSettings === "function") {
    return api as PreviewWidgetApi;
  }
  return null;
}

function useElementWidth(): [React.RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry?.contentRect.width ?? null);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width];
}

export function MessengerSettingsPreview({
  formState,
  workspaceId,
}: {
  formState: MessengerSettingsFormState;
  workspaceId: Id<"workspaces">;
}): React.JSX.Element {
  const { convexUrl, isLoading: isBackendLoading } = useBackend();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [status, setStatus] = useState<PreviewStatus>("loading");
  const [containerRef, containerWidth] = useElementWidth();

  const previewSettings = useMemo(() => toMessengerPreviewSettings(formState), [formState]);
  const previewSettingsRef = useRef(previewSettings);
  previewSettingsRef.current = previewSettings;

  const srcDoc = useMemo(() => buildPreviewDocument(WIDGET_SCRIPT_URL), []);

  // Start the widget once the iframe has loaded and the runtime is there
  const [frameLoaded, setFrameLoaded] = useState(false);
  useEffect(() => {
    if (!frameLoaded || !convexUrl) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const api = getPreviewWidgetApi(frameRef.current);
      if (api) {
        clearInterval(timer);
        try {
          api.init({ convexUrl, workspaceId, previewSettings: previewSettingsRef.current });
          setStatus("ready");
        } catch {
          setStatus("unavailable");
        }
      } else if (Date.now() - startedAt > READY_TIMEOUT_MS) {
        clearInterval(timer);
        setStatus("unavailable");
      }
    }, READY_POLL_MS);
    // No destroy() on unmount: the iframe goes with its widget, and destroy() would clear the
    // stored session that this page's own support widget shares through localStorage.
    return () => clearInterval(timer);
  }, [frameLoaded, convexUrl, workspaceId]);

  useEffect(() => {
    if (status !== "ready") return;
    getPreviewWidgetApi(frameRef.current)?.updatePreviewSettings(previewSettings);
  }, [status, previewSettings]);

  const backendMissing = !isBackendLoading && !convexUrl;
  const unavailable = status === "unavailable" || backendMissing;
  const scale = containerWidth ? Math.min(1, containerWidth / VISIBLE_WIDTH) : 1;
  const frameWidth = Math.max(FRAME_MIN_WIDTH, (containerWidth ?? 0) / scale);
  const side = formState.launcherPosition === "left" ? "left" : "right";

  return (
    <section className="terminal-card overflow-hidden rounded-2xl" aria-label="Messenger preview">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <p className="label-mono text-muted-foreground">Live preview</p>
        <p className="text-[11px] text-muted-foreground">Unsaved changes included</p>
      </div>

      <div
        ref={containerRef}
        className="relative overflow-hidden"
        style={{ height: FRAME_HEIGHT * scale }}
      >
        {unavailable ? (
          <div
            className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center"
            data-testid="messenger-preview-unavailable"
          >
            <p className="text-sm font-medium text-foreground">Preview unavailable</p>
            <p className="max-w-xs text-xs text-muted-foreground">
              The widget could not be loaded here. Save your changes and check them in the live
              widget preview.
            </p>
            <Link href="/widget-preview" className="text-xs text-primary hover:underline">
              Open the live widget preview
            </Link>
          </div>
        ) : (
          <>
            {status === "loading" && (
              <Skeleton className="absolute inset-4" data-testid="messenger-preview-loading" />
            )}
            <iframe
              ref={frameRef}
              title="Messenger preview"
              srcDoc={srcDoc}
              onLoad={() => setFrameLoaded(true)}
              data-testid="messenger-preview-frame"
              className="absolute bottom-0 border-0"
              style={{
                [side]: 0,
                width: frameWidth,
                height: FRAME_HEIGHT,
                transform: `scale(${scale})`,
                transformOrigin: `bottom ${side}`,
                visibility: status === "ready" ? "visible" : "hidden",
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}
