import * as Sentry from "@sentry/browser";
import { scrubErrorEvent } from "@answel/web-shared";

/**
 * Error reports of the web app to Better Stack Errors, through the Sentry SDK (#55). Next.js
 * runs this file in the browser before the app starts. Without NEXT_PUBLIC_ANSWEL_ERRORS_DSN at
 * build time, nothing is reported.
 *
 * The app shows visitors' messages and contacts: every report goes through `scrubErrorEvent`,
 * and breadcrumbs (clicked text, console output) are not collected.
 */
const dsn = process.env.NEXT_PUBLIC_ANSWEL_ERRORS_DSN?.trim();

if (dsn) {
  Sentry.init({
    dsn,
    release: process.env.NEXT_PUBLIC_ANSWEL_SOURCE_COMMIT || undefined,
    environment: process.env.NODE_ENV,
    integrations: (defaults) =>
      defaults.filter((integration) => integration.name !== "Breadcrumbs"),
    beforeSend: (event) => scrubErrorEvent(event),
  });
}
