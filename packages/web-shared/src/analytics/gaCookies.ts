import { readCookie } from "./cookies";

/**
 * Parses the GA4 client_id from the first-party _ga cookie.
 * Format: GA1.1.<random>.<timestamp> -> "<random>.<timestamp>".
 */
export function parseGaClientId(cookieString?: string): string | undefined {
  const value = readCookie("_ga", cookieString);
  if (!value) {
    return undefined;
  }
  const segments = value.split(".");
  if (segments.length < 4) {
    return undefined;
  }
  const clientId = `${segments[segments.length - 2]}.${segments[segments.length - 1]}`;
  return /^\d+\.\d+$/.test(clientId) ? clientId : undefined;
}

function parseSessionIdFromGaContainerCookie(value: string): string | undefined {
  // GS1 format: GS1.1.<session_id>.<session_count>....
  if (value.startsWith("GS1.")) {
    const parts = value.split(".");
    const sessionId = parts[2];
    return sessionId && /^\d+$/.test(sessionId) ? sessionId : undefined;
  }
  // GS2 format: GS2.1.s<session_id>$o1$g1...
  if (value.startsWith("GS2.")) {
    const match = /\.s(\d+)(?:\$|$)/.exec(value);
    return match?.[1];
  }
  return undefined;
}

/**
 * Parses the GA4 session_id from the _ga_<CONTAINER_ID> cookie.
 * When measurementId (e.g. "G-ABCDEF1234") is provided, reads _ga_ABCDEF1234 directly;
 * otherwise inspects the first matching _ga_* cookie.
 */
export function parseGaSessionId(
  cookieString?: string,
  measurementId?: string
): string | undefined {
  const raw = cookieString ?? (typeof document !== "undefined" ? document.cookie : "");
  if (!raw) {
    return undefined;
  }
  if (measurementId) {
    const suffix = measurementId.trim().replace(/^G-/i, "");
    if (suffix) {
      const value = readCookie(`_ga_${suffix}`, raw);
      if (value) {
        return parseSessionIdFromGaContainerCookie(value);
      }
    }
  }
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith("_ga_")) {
      continue;
    }
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) {
      continue;
    }
    const value = trimmed.slice(eqIndex + 1);
    const parsed = parseSessionIdFromGaContainerCookie(value);
    if (parsed) {
      return parsed;
    }
  }
  return undefined;
}
