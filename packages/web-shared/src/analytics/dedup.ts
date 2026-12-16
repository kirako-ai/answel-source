const DEDUP_STORAGE_KEY = "answel_analytics_sent_events";
const MAX_STORED_EVENT_KEYS = 100;

const memoryClaimedKeys = new Set<string>();

function readStoredKeys(): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(DEDUP_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

function writeStoredKeys(keys: string[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const bounded = keys.slice(-MAX_STORED_EVENT_KEYS);
    window.localStorage.setItem(DEDUP_STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // Storage blocked: in-memory deduplication still prevents duplicates within the page lifetime.
  }
}

/**
 * Claims an event key so the same conversion (e.g. purchase:<transactionId> or sign_up:<userId>)
 * fires at most once across reloads in the same browser.
 * Returns true if this is the first claim, false if already sent.
 */
export function claimEventOnce(eventKey: string): boolean {
  const normalized = eventKey.trim();
  if (!normalized) {
    return false;
  }
  if (memoryClaimedKeys.has(normalized)) {
    return false;
  }
  const stored = readStoredKeys();
  if (stored.includes(normalized)) {
    memoryClaimedKeys.add(normalized);
    return false;
  }
  memoryClaimedKeys.add(normalized);
  writeStoredKeys([...stored, normalized]);
  return true;
}

export function hasEventBeenClaimed(eventKey: string): boolean {
  const normalized = eventKey.trim();
  if (!normalized) {
    return false;
  }
  return memoryClaimedKeys.has(normalized) || readStoredKeys().includes(normalized);
}

export function resetEventDedupForTests(): void {
  memoryClaimedKeys.clear();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(DEDUP_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions in test environments.
    }
  }
}
