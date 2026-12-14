/**
 * Removes personal data from an error report before it leaves the browser (#55). The widget
 * runs on customers' sites and the app shows visitors' messages: a report keeps the error, its
 * stack and the browser, never who the user is, what they typed or where exactly they were.
 *
 * Works on the shape of a Sentry event without depending on the SDK.
 */

type ScrubbableFrame = { abs_path?: string; filename?: string; vars?: unknown };
type ScrubbableException = {
  value?: string;
  stacktrace?: { frames?: ScrubbableFrame[] };
};

export type ScrubbableEvent = {
  message?: string;
  user?: unknown;
  extra?: unknown;
  breadcrumbs?: unknown;
  contexts?: Record<string, unknown>;
  request?: {
    url?: string;
    headers?: unknown;
    cookies?: unknown;
    data?: unknown;
    query_string?: unknown;
    env?: unknown;
  };
  exception?: { values?: ScrubbableException[] };
};

// Device and runtime facts only, nothing about the person
const KEPT_CONTEXTS = new Set(["browser", "os", "device", "runtime", "react"]);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone numbers, card numbers and other long runs of digits
const LONG_NUMBER = /\+?\d[\d\s().-]{7,}\d/g;
const MAX_TEXT_LENGTH = 500;

export function scrubText(text: string): string {
  const redacted = text.replace(EMAIL, "[email]").replace(LONG_NUMBER, "[number]");
  return redacted.length > MAX_TEXT_LENGTH ? `${redacted.slice(0, MAX_TEXT_LENGTH)}...` : redacted;
}

/** The address without its query string and fragment, which can carry tokens or e-mails. */
export function scrubUrl(url: string): string {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
}

export function scrubErrorEvent<T extends ScrubbableEvent>(event: T): T {
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;

  if (event.contexts) {
    for (const key of Object.keys(event.contexts)) {
      if (!KEPT_CONTEXTS.has(key)) {
        delete event.contexts[key];
      }
    }
  }

  if (event.request) {
    delete event.request.headers;
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.query_string;
    delete event.request.env;
    if (event.request.url) {
      event.request.url = scrubUrl(event.request.url);
    }
  }

  if (event.message) {
    event.message = scrubText(event.message);
  }

  for (const exception of event.exception?.values ?? []) {
    if (exception.value) {
      exception.value = scrubText(exception.value);
    }
    for (const frame of exception.stacktrace?.frames ?? []) {
      delete frame.vars;
      if (frame.abs_path) frame.abs_path = scrubUrl(frame.abs_path);
      if (frame.filename) frame.filename = scrubUrl(frame.filename);
    }
  }

  return event;
}
