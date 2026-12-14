import { EVENT_QUEUE_STORAGE_KEY } from "../lib/eventBatcher";

const SESSION_ID_STORAGE_KEY = "answel_session_id";
const VISITOR_ID_STORAGE_KEY = "answel_visitor_id";
const VISITOR_LANGUAGE_STORAGE_KEY = "answel_visitor_language";
const EMAIL_DISMISSED_STORAGE_KEY = "answel_email_dismissed";

export function generateSessionId(): string {
  const stored = localStorage.getItem(SESSION_ID_STORAGE_KEY);
  if (stored) return stored;
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const newId = `session_${hex}`;
  localStorage.setItem(SESSION_ID_STORAGE_KEY, newId);
  return newId;
}

/** Clears persisted session identifiers and per-session browser state on widget destroy. */
export function clearStoredSession(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(SESSION_ID_STORAGE_KEY);
      localStorage.removeItem(VISITOR_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(VISITOR_LANGUAGE_STORAGE_KEY);
      sessionStorage.removeItem(EVENT_QUEUE_STORAGE_KEY);
      sessionStorage.removeItem(EMAIL_DISMISSED_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}
