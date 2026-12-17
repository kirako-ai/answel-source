import { describe, expect, it } from "vitest";
import type { Id } from "@answel/convex/dataModel";
import {
  buildMessengerSettingsMutationInput,
  createMessengerSettingsFormState,
  isValidLauncherIconUrl,
  toMessengerPreviewSettings,
  toggleMessengerLanguage,
} from "./messengerSettingsForm";

describe("messengerSettingsForm", () => {
  it("builds form state from defaults and normalizes nullable strings", () => {
    const state = createMessengerSettingsFormState({
      teamIntroduction: null,
      privacyPolicyUrl: null,
      logo: null,
    });

    expect(state.primaryColor).toBe("#0a0a0a");
    expect(state.teamIntroduction).toBe("");
    expect(state.privacyPolicyUrl).toBe("");
    expect(state.logoPreview).toBeNull();
    expect(state.supportedLanguages).toEqual(["en", "fr", "es", "de"]);
  });

  it("drops languages the widget no longer offers", () => {
    const state = createMessengerSettingsFormState({
      supportedLanguages: ["it", "fr", "ja"],
      defaultLanguage: "it",
    });

    expect(state.supportedLanguages).toEqual(["fr"]);
    expect(state.defaultLanguage).toBe("fr");
  });

  it("keeps at least one language and reassigns the default language when removing it", () => {
    const state = createMessengerSettingsFormState({
      supportedLanguages: ["en", "fr"],
      defaultLanguage: "fr",
    });

    const removedDefault = toggleMessengerLanguage(state, "fr");
    expect(removedDefault.supportedLanguages).toEqual(["en"]);
    expect(removedDefault.defaultLanguage).toBe("en");

    const singleLanguage = toggleMessengerLanguage(
      createMessengerSettingsFormState({
        supportedLanguages: ["en"],
        defaultLanguage: "en",
      }),
      "en"
    );
    expect(singleLanguage.supportedLanguages).toEqual(["en"]);
    expect(singleLanguage.defaultLanguage).toBe("en");
  });
});

describe("launcher icon URL (#517)", () => {
  it("reads, validates and saves the launcher icon URL", () => {
    expect(createMessengerSettingsFormState().launcherIconUrl).toBe("");
    expect(
      createMessengerSettingsFormState({ launcherIconUrl: "https://cdn.example.com/icon.svg" })
        .launcherIconUrl
    ).toBe("https://cdn.example.com/icon.svg");

    expect(isValidLauncherIconUrl("")).toBe(true);
    expect(isValidLauncherIconUrl("https://cdn.example.com/icon.svg")).toBe(true);
    expect(isValidLauncherIconUrl("cdn.example.com/icon.svg")).toBe(false);
    expect(isValidLauncherIconUrl("javascript:alert(1)")).toBe(false);

    const workspaceId = "workspace_1" as Id<"workspaces">;
    const emptyIcon = buildMessengerSettingsMutationInput(
      workspaceId,
      createMessengerSettingsFormState()
    );
    expect(emptyIcon.launcherIconUrl).toBeNull();
    const withIcon = buildMessengerSettingsMutationInput(workspaceId, {
      ...createMessengerSettingsFormState(),
      launcherIconUrl: "  https://cdn.example.com/icon.svg ",
    });
    expect(withIcon.launcherIconUrl).toBe("https://cdn.example.com/icon.svg");
  });
});

describe("background color (#510)", () => {
  it("no longer reads nor saves the background color the widget stopped using", () => {
    const state = createMessengerSettingsFormState({ backgroundColor: "#112233" });
    expect(state).not.toHaveProperty("backgroundColor");

    const input = buildMessengerSettingsMutationInput("workspace_1" as Id<"workspaces">, state);
    expect(input).not.toHaveProperty("backgroundColor");
    expect(toMessengerPreviewSettings(state)).not.toHaveProperty("backgroundColor");
  });
});

describe("toMessengerPreviewSettings (#517)", () => {
  it("passes the edited settings to the widget preview", () => {
    const settings = toMessengerPreviewSettings({
      ...createMessengerSettingsFormState(),
      primaryColor: "#ff5500",
      themeMode: "dark",
      launcherPosition: "left",
      launcherSideSpacing: 32,
      logoPreview: "data:image/png;base64,AAAA",
      launcherIconUrl: "https://cdn.example.com/icon.svg",
      welcomeMessage: "Hello",
      teamIntroduction: "",
    });

    expect(settings).toMatchObject({
      primaryColor: "#ff5500",
      themeMode: "dark",
      launcherPosition: "left",
      launcherSideSpacing: 32,
      logo: "data:image/png;base64,AAAA",
      launcherIconUrl: "https://cdn.example.com/icon.svg",
      welcomeMessage: "Hello",
      teamIntroduction: null,
    });
  });

  it("leaves out values still being typed and keeps spacings in range", () => {
    const settings = toMessengerPreviewSettings({
      ...createMessengerSettingsFormState(),
      primaryColor: "#ff55",
      launcherIconUrl: "https://",
      launcherSideSpacing: 250,
      launcherBottomSpacing: Number.NaN,
    });

    expect(settings).not.toHaveProperty("primaryColor");
    expect(settings.launcherIconUrl).toBeNull();
    expect(settings.launcherSideSpacing).toBe(100);
    expect(settings.launcherBottomSpacing).toBe(0);
  });
});
