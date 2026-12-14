/**
 * Random key of this browser on the public help center (#192). It only lets the server count a
 * view once per day and keep one vote per article; it is not linked to any visitor record.
 */
const STORAGE_KEY = "answel_help_center_viewer";
const KEY_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

let memoryKey: string | null = null;

function createKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  let key = "";
  while (key.length < 32) {
    key += Math.random().toString(36).slice(2);
  }
  return key.slice(0, 32);
}

export function getHelpCenterViewerKey(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && KEY_PATTERN.test(stored)) {
      return stored;
    }
    const key = createKey();
    window.localStorage.setItem(STORAGE_KEY, key);
    return key;
  } catch {
    // Storage blocked: one key for this page load
    memoryKey ??= createKey();
    return memoryKey;
  }
}
