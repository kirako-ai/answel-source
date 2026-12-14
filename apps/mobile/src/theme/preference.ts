import type { ThemeScheme } from "./tokens";

export type ThemePreference = "dark" | "light" | "system";

export const THEME_PREFERENCES: readonly ThemePreference[] = ["dark", "light", "system"];

// Same default as the web app: dark, also on first launch (the identity says "dark by default").
export const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";

export const THEME_STORAGE_KEY = "answel.mobile.theme";

export function parseThemePreference(value: string | null | undefined): ThemePreference {
  return value === "dark" || value === "light" || value === "system"
    ? value
    : DEFAULT_THEME_PREFERENCE;
}

export function resolveScheme(
  preference: ThemePreference,
  systemScheme: string | null | undefined
): ThemeScheme {
  if (preference === "system") return systemScheme === "light" ? "light" : "dark";
  return preference;
}
