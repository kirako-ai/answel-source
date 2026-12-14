import {
  BrowserClient,
  Scope,
  dedupeIntegration,
  defaultStackParser,
  linkedErrorsIntegration,
  makeFetchTransport,
} from "@sentry/browser";
import { scrubErrorEvent } from "@answel/web-shared";

/**
 * Error reports of the widget to Better Stack Errors, through the Sentry SDK (#55).
 *
 * The widget runs on customers' sites, which may use Sentry themselves: no global `init`, a
 * client of its own on its own scope, and only errors that come from the widget's code. Every
 * report goes through `scrubErrorEvent` first: no visitor data leaves the browser.
 * Without `VITE_ANSWEL_ERRORS_DSN` at build time, nothing is reported.
 */

// Errors whose stack goes through the widget's own script: the URL it was loaded from
// (cdn.answel.com/v/<version>/widget.js in production), or the bundle name in development
const WIDGET_SCRIPT_URL =
  typeof document !== "undefined"
    ? (document.currentScript as HTMLScriptElement | null)?.src.split("?")[0]
    : undefined;
const WIDGET_STACK_MARKERS = [WIDGET_SCRIPT_URL, "answel-widget"].filter(
  (marker): marker is string => Boolean(marker)
);

declare const __ANSWEL_WIDGET_VERSION__: string;

let scope: Scope | null = null;

function fromWidget(error: unknown): boolean {
  const stack = error instanceof Error ? error.stack : undefined;
  return Boolean(stack && WIDGET_STACK_MARKERS.some((marker) => stack.includes(marker)));
}

export function reportWidgetError(error: unknown): void {
  scope?.captureException(error);
}

export function initWidgetErrorReporting(): void {
  const dsn = import.meta.env.VITE_ANSWEL_ERRORS_DSN?.trim();
  if (scope || !dsn || typeof window === "undefined") {
    return;
  }
  const client = new BrowserClient({
    dsn,
    release: `answel-widget@${__ANSWEL_WIDGET_VERSION__}`,
    environment: import.meta.env.MODE,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    // No global handlers, breadcrumbs or wrapped browser APIs: they would catch the host
    // page's errors and record what the visitor does
    integrations: [dedupeIntegration(), linkedErrorsIntegration()],
    beforeSend: (event) => scrubErrorEvent(event),
  });
  scope = new Scope();
  scope.setClient(client);
  scope.setTag("commit", import.meta.env.VITE_ANSWEL_SOURCE_COMMIT ?? "unknown");
  client.init();

  window.addEventListener("error", (event) => {
    if (fromWidget(event.error)) reportWidgetError(event.error);
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (fromWidget(event.reason)) reportWidgetError(event.reason);
  });
}
