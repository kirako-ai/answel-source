import { useColorScheme } from "react-native";
import {
  normalizePublicMessengerSettings,
  type PublicMessengerSettings,
} from "@answel/types";
import { sdkQueryRef, useSdkQuery } from "../internal/convex";
import { useSdkResolvedWorkspaceId } from "../internal/answelContext";
import { createAnswelTheme, type AnswelTheme } from "../theme/theme";

export type { AnswelTheme };

export type MessengerSettings = PublicMessengerSettings;

const PUBLIC_SETTINGS_REF = sdkQueryRef("messengerSettings:getPublicSettings");

export function useMessengerSettings(): {
  settings: MessengerSettings;
  theme: AnswelTheme;
  isLoading: boolean;
} {
  const workspaceId = useSdkResolvedWorkspaceId();
  const systemColorScheme = useColorScheme();

  const settingsData = useSdkQuery<Partial<PublicMessengerSettings>>(
    PUBLIC_SETTINGS_REF,
    workspaceId ? { workspaceId } : "skip"
  );

  const settings: MessengerSettings = normalizePublicMessengerSettings(
    settingsData as Partial<PublicMessengerSettings> | undefined
  );

  // Determine effective theme mode
  const effectiveThemeMode =
    settings.themeMode === "system" ? (systemColorScheme ?? "light") : settings.themeMode;

  const isDark = effectiveThemeMode === "dark";
  const theme = createAnswelTheme(settings.primaryColor, settings.backgroundColor, isDark);

  return {
    settings,
    theme,
    isLoading: settingsData === undefined,
  };
}

export function useAnswelTheme(): AnswelTheme {
  const { theme } = useMessengerSettings();
  return theme;
}
