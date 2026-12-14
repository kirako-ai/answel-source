// Theme of the admin app (docs/design.md): dark by default, light or the system setting when the
// user picks it. The choice lives in localStorage, per browser.

export type ThemePreference = "dark" | "light" | "system";
export type ResolvedTheme = "dark" | "light";

export const THEME_STORAGE_KEY = "answel.web.theme";
export const THEME_CHANGED_EVENT = "answel:theme-changed";
export const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === "light" || value === "system" || value === "dark"
    ? value
    : DEFAULT_THEME_PREFERENCE;
}

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersLight: boolean
): ResolvedTheme {
  if (preference === "system") {
    return systemPrefersLight ? "light" : "dark";
  }
  return preference;
}

export function loadThemePreference(storage?: StorageLike): ThemePreference {
  try {
    return parseThemePreference(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function saveThemePreference(preference: ThemePreference, storage?: StorageLike): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage can be unavailable (private mode, blocked site data): the choice lasts this page only.
  }
}

function systemPrefersLight(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: light)").matches
    : false;
}

export function applyThemePreference(preference: ThemePreference): ResolvedTheme {
  const theme = resolveTheme(preference, systemPrefersLight());
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
  }
  return theme;
}

// Runs in <head> before the first paint, so a light-theme user never sees a dark flash.
// Keep it in sync with parseThemePreference and resolveTheme.
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)});var l=p==="light"||(p==="system"&&window.matchMedia("(prefers-color-scheme: light)").matches);document.documentElement.dataset.theme=l?"light":"dark";}catch(e){document.documentElement.dataset.theme="dark";}})();`;
