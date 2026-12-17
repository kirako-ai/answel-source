import type { Id } from "@answel/convex/dataModel";
import { getDefaultPublicMessengerSettings, type PublicMessengerSettings } from "@answel/types";

// The widget's built-in texts exist in these languages only (decision of 2026-12-11, #22).
export const SUPPORTED_LANGUAGES = [
  { code: "en", name: "English" },
  { code: "fr", name: "French" },
  { code: "es", name: "Spanish" },
  { code: "de", name: "German" },
] as const;

export interface MessengerSettingsFormState {
  primaryColor: string;
  backgroundColor: string;
  logoPreview: string | null;
  themeMode: PublicMessengerSettings["themeMode"];
  launcherPosition: PublicMessengerSettings["launcherPosition"];
  launcherSideSpacing: number;
  launcherBottomSpacing: number;
  showLauncher: boolean;
  launcherIconUrl: string;
  welcomeMessage: string;
  teamIntroduction: string;
  showTeammateAvatars: boolean;
  supportedLanguages: string[];
  defaultLanguage: string;
  privacyPolicyUrl: string;
  mobileEnabled: boolean;
}

export function createMessengerSettingsFormState(
  settings?: Partial<PublicMessengerSettings> & { logo?: string | null }
): MessengerSettingsFormState {
  const defaults = getDefaultPublicMessengerSettings();

  return {
    primaryColor: settings?.primaryColor ?? defaults.primaryColor,
    backgroundColor: settings?.backgroundColor ?? defaults.backgroundColor,
    logoPreview: settings?.logo ?? null,
    themeMode: settings?.themeMode ?? defaults.themeMode,
    launcherPosition: settings?.launcherPosition ?? defaults.launcherPosition,
    launcherSideSpacing: settings?.launcherSideSpacing ?? defaults.launcherSideSpacing,
    launcherBottomSpacing: settings?.launcherBottomSpacing ?? defaults.launcherBottomSpacing,
    showLauncher: settings?.showLauncher ?? defaults.showLauncher,
    launcherIconUrl: settings?.launcherIconUrl ?? "",
    welcomeMessage: settings?.welcomeMessage ?? defaults.welcomeMessage,
    teamIntroduction: settings?.teamIntroduction ?? "",
    showTeammateAvatars: settings?.showTeammateAvatars ?? defaults.showTeammateAvatars,
    ...toFormLanguages(
      settings?.supportedLanguages ?? defaults.supportedLanguages,
      settings?.defaultLanguage ?? defaults.defaultLanguage
    ),
    privacyPolicyUrl: settings?.privacyPolicyUrl ?? "",
    mobileEnabled: settings?.mobileEnabled ?? defaults.mobileEnabled,
  };
}

// Languages saved before the list was cut to four (#22) are dropped from the form.
function toFormLanguages(
  savedLanguages: readonly string[],
  savedDefault: string
): { supportedLanguages: string[]; defaultLanguage: string } {
  const offered = new Set<string>(SUPPORTED_LANGUAGES.map((language) => language.code));
  const supportedLanguages = savedLanguages.filter((code) => offered.has(code));
  if (supportedLanguages.length === 0) {
    supportedLanguages.push("en");
  }
  const defaultLanguage = supportedLanguages.includes(savedDefault)
    ? savedDefault
    : supportedLanguages[0];
  return { supportedLanguages, defaultLanguage };
}

export function toggleMessengerLanguage(
  state: MessengerSettingsFormState,
  code: string
): MessengerSettingsFormState {
  if (state.supportedLanguages.includes(code)) {
    if (state.supportedLanguages.length === 1) {
      return state;
    }

    const supportedLanguages = state.supportedLanguages.filter((language) => language !== code);
    return {
      ...state,
      supportedLanguages,
      defaultLanguage:
        state.defaultLanguage === code ? supportedLanguages[0] : state.defaultLanguage,
    };
  }

  return {
    ...state,
    supportedLanguages: [...state.supportedLanguages, code],
  };
}

const HEX_COLOR_PATTERN = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i;

/** Empty, or an http(s) address: the backend accepts any URL, the launcher only loads images. */
export function isValidLauncherIconUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return true;
  }
  try {
    const url = new URL(trimmed);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Settings shown by the widget preview (#517), unsaved edits included. A value still being typed
 * (a color or an address not complete yet) is left out, and the widget keeps the saved one.
 */
export function toMessengerPreviewSettings(
  state: MessengerSettingsFormState
): Partial<PublicMessengerSettings> {
  const launcherIconUrl = state.launcherIconUrl.trim();
  return {
    ...(HEX_COLOR_PATTERN.test(state.primaryColor) ? { primaryColor: state.primaryColor } : {}),
    ...(HEX_COLOR_PATTERN.test(state.backgroundColor)
      ? { backgroundColor: state.backgroundColor }
      : {}),
    themeMode: state.themeMode,
    launcherPosition: state.launcherPosition,
    launcherSideSpacing: clampSpacing(state.launcherSideSpacing),
    launcherBottomSpacing: clampSpacing(state.launcherBottomSpacing),
    showLauncher: state.showLauncher,
    launcherIconUrl:
      launcherIconUrl && isValidLauncherIconUrl(launcherIconUrl) ? launcherIconUrl : null,
    logo: state.logoPreview,
    welcomeMessage: state.welcomeMessage,
    teamIntroduction: state.teamIntroduction || null,
    showTeammateAvatars: state.showTeammateAvatars,
    supportedLanguages: state.supportedLanguages,
    defaultLanguage: state.defaultLanguage,
    privacyPolicyUrl: state.privacyPolicyUrl || null,
  };
}

// The backend accepts 0 to 100 pixels
function clampSpacing(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
}

export function buildMessengerSettingsMutationInput(
  workspaceId: Id<"workspaces">,
  state: MessengerSettingsFormState
) {
  return {
    workspaceId,
    primaryColor: state.primaryColor,
    backgroundColor: state.backgroundColor,
    themeMode: state.themeMode,
    launcherPosition: state.launcherPosition,
    launcherSideSpacing: state.launcherSideSpacing,
    launcherBottomSpacing: state.launcherBottomSpacing,
    showLauncher: state.showLauncher,
    launcherIconUrl: state.launcherIconUrl.trim() || null,
    welcomeMessage: state.welcomeMessage,
    teamIntroduction: state.teamIntroduction || null,
    showTeammateAvatars: state.showTeammateAvatars,
    supportedLanguages: state.supportedLanguages,
    defaultLanguage: state.defaultLanguage,
    privacyPolicyUrl: state.privacyPolicyUrl || null,
    mobileEnabled: state.mobileEnabled,
  };
}
