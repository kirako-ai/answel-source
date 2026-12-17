import { useState, useEffect, useMemo } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  getDefaultPublicMessengerSettings,
  normalizePublicMessengerSettings,
  type PublicMessengerSettings,
} from "@answel/types";
import { getPortalTarget, getThemeRoot } from "../portal";
import { useWidgetQuery, widgetQueryRef } from "../lib/convex/hooks";
import { computeWidgetThemeVariables, readableTextOnColor } from "../utils/themeColors";

export type MessengerSettings = PublicMessengerSettings;

const DEFAULT_SETTINGS: MessengerSettings = getDefaultPublicMessengerSettings();

const publicMessengerSettingsQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces"> },
  Partial<PublicMessengerSettings> | null
>("messengerSettings:getPublicSettings");

function getEffectiveTheme(themeMode: "light" | "dark" | "system"): "light" | "dark" {
  if (themeMode === "system") {
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return themeMode;
}

/** Build a workspace-scoped cache key so different workspaces never collide. */
function settingsCacheKey(workspaceId: string): string {
  return `answel_settings_cache_${workspaceId}`;
}

export function useWidgetSettings(
  activeWorkspaceId: string | undefined,
  isValidIdFormat: boolean,
  // Settings preview of the admin app (#517): shown over the saved settings, never cached
  previewSettings: Partial<PublicMessengerSettings> | null = null
) {
  // Messenger customization settings
  const messengerSettingsData = useWidgetQuery(
    publicMessengerSettingsQueryRef,
    isValidIdFormat ? { workspaceId: activeWorkspaceId as Id<"workspaces"> } : "skip"
  ) as Partial<PublicMessengerSettings> | null | undefined;

  // Merge fetched settings with defaults, cache in localStorage scoped by workspace
  const savedSettings = useMemo<MessengerSettings>(() => {
    if (messengerSettingsData) {
      const normalizedSettings = normalizePublicMessengerSettings(
        messengerSettingsData as Partial<PublicMessengerSettings>
      );

      // Cache settings for faster initial render next time (scoped per workspace)
      try {
        if (activeWorkspaceId) {
          localStorage.setItem(
            settingsCacheKey(activeWorkspaceId),
            JSON.stringify(normalizedSettings)
          );
        }
      } catch {
        // Ignore localStorage errors
      }
      return normalizedSettings;
    }
    // Try to load cached settings scoped to this workspace
    try {
      if (activeWorkspaceId) {
        const cached = localStorage.getItem(settingsCacheKey(activeWorkspaceId));
        if (cached) {
          return normalizePublicMessengerSettings(
            JSON.parse(cached) as Partial<PublicMessengerSettings>
          );
        }
      }
    } catch {
      // Ignore parse errors
    }
    return DEFAULT_SETTINGS;
  }, [messengerSettingsData, activeWorkspaceId]);

  const messengerSettings = useMemo<MessengerSettings>(
    () =>
      previewSettings
        ? normalizePublicMessengerSettings({ ...savedSettings, ...previewSettings })
        : savedSettings,
    [savedSettings, previewSettings]
  );

  // Determine effective theme (light/dark) based on settings
  const [effectiveTheme, setEffectiveTheme] = useState<"light" | "dark">(() =>
    getEffectiveTheme(messengerSettings.themeMode)
  );

  // Listen for system theme changes when in system mode
  useEffect(() => {
    setEffectiveTheme(getEffectiveTheme(messengerSettings.themeMode));

    if (messengerSettings.themeMode === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = (e: MediaQueryListEvent) => {
        setEffectiveTheme(e.matches ? "dark" : "light");
      };
      mediaQuery.addEventListener("change", handler);
      return () => mediaQuery.removeEventListener("change", handler);
    }
  }, [messengerSettings.themeMode]);

  // Apply CSS custom properties for theming.
  // With Shadow DOM the properties go on the shadow host (:host) so they
  // inherit into the shadow tree. Falls back to document.documentElement
  // when Shadow DOM is not in use.
  useEffect(() => {
    const root = getThemeRoot();
    const themeVariables = computeWidgetThemeVariables(
      messengerSettings.primaryColor,
      messengerSettings.backgroundColor,
      effectiveTheme
    );
    for (const [property, value] of Object.entries(themeVariables)) {
      root.style.setProperty(property, value);
    }
    root.style.setProperty(
      "--answel-launcher-bottom",
      `${messengerSettings.launcherBottomSpacing}px`
    );

    if (messengerSettings.launcherPosition === "left") {
      root.style.setProperty(
        "--answel-launcher-position-left",
        `${messengerSettings.launcherSideSpacing}px`
      );
      root.style.setProperty("--answel-launcher-position-right", "auto");
    } else {
      root.style.setProperty(
        "--answel-launcher-position-right",
        `${messengerSettings.launcherSideSpacing}px`
      );
      root.style.setProperty("--answel-launcher-position-left", "auto");
    }

    const portalTarget = getPortalTarget();
    if (portalTarget !== document.body) {
      portalTarget.classList.toggle("answel-theme-dark", effectiveTheme === "dark");
    }
  }, [messengerSettings, effectiveTheme]);

  return { messengerSettings, effectiveTheme };
}

export { DEFAULT_SETTINGS, getEffectiveTheme, readableTextOnColor };
