"use client";

import type { Dispatch, SetStateAction } from "react";
import { Button, Input, SettingGroup, SettingRow, Slider, Switch, Textarea } from "@answel/ui";
import { ImageIcon, X } from "lucide-react";
import type { MessengerSettingsFormState } from "./messengerSettingsForm";
import {
  SUPPORTED_LANGUAGES,
  isValidLauncherIconUrl,
  toggleMessengerLanguage,
} from "./messengerSettingsForm";

interface MessengerSettingsFormFieldsProps {
  formState: MessengerSettingsFormState;
  setFormState: Dispatch<SetStateAction<MessengerSettingsFormState>>;
  isSaving: boolean;
  isUploadingLogo: boolean;
  onSave: () => void;
  onLogoUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onDeleteLogo: () => void;
}

const selectClassName =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground";

export function MessengerSettingsFormFields({
  formState,
  setFormState,
  isSaving,
  isUploadingLogo,
  onSave,
  onLogoUpload,
  onDeleteLogo,
}: MessengerSettingsFormFieldsProps): React.JSX.Element {
  const updateField = <Key extends keyof MessengerSettingsFormState>(
    key: Key,
    value: MessengerSettingsFormState[Key]
  ) => {
    setFormState((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const launcherIconUrlValid = isValidLauncherIconUrl(formState.launcherIconUrl);

  const handleToggleLanguage = (code: string) => {
    setFormState((current) => toggleMessengerLanguage(current, code));
  };

  return (
    <div className="space-y-6">
      <SettingGroup title="Branding" headingLevel={3}>
        <div className="space-y-3 px-5 py-4">
          <p className="text-sm font-medium text-foreground">Logo</p>
          <div className="flex items-center gap-4">
            {formState.logoPreview ? (
              <div className="relative">
                <img
                  src={formState.logoPreview}
                  alt="Logo preview"
                  className="h-16 w-16 rounded-lg border border-border object-contain"
                />
                <button
                  type="button"
                  onClick={onDeleteLogo}
                  className="absolute -right-2 -top-2 rounded-full bg-destructive p-1 text-destructive-foreground hover:bg-destructive/90"
                >
                  <span className="sr-only">Delete logo</span>
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground">
                <ImageIcon className="h-6 w-6" />
              </div>
            )}
            <div>
              <label className="cursor-pointer">
                <span className="text-sm text-primary hover:underline">
                  {isUploadingLogo ? "Uploading..." : "Upload logo"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={onLogoUpload}
                  className="hidden"
                  disabled={isUploadingLogo}
                />
              </label>
              <p className="text-xs text-muted-foreground">Max 100KB, PNG or JPG</p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="messenger-primary-color">
              Primary Color
            </label>
            <div className="flex items-center gap-2">
              <input
                id="messenger-primary-color"
                type="color"
                value={formState.primaryColor}
                onChange={(event) => updateField("primaryColor", event.target.value)}
                className="h-10 w-10 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
              />
              <Input
                value={formState.primaryColor}
                onChange={(event) => updateField("primaryColor", event.target.value)}
                placeholder="#0a0a0a"
                className="flex-1 font-mono text-sm"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="messenger-header-color">
              Header Color
            </label>
            <div className="flex items-center gap-2">
              <input
                id="messenger-header-color"
                type="color"
                value={formState.backgroundColor}
                onChange={(event) => updateField("backgroundColor", event.target.value)}
                className="h-10 w-10 cursor-pointer rounded-lg border border-border bg-surface p-0.5"
              />
              <Input
                value={formState.backgroundColor}
                onChange={(event) => updateField("backgroundColor", event.target.value)}
                placeholder="#0a0a0a"
                className="flex-1 font-mono text-sm"
              />
            </div>
          </div>
        </div>
      </SettingGroup>

      <SettingGroup title="Theme" headingLevel={3}>
        <SettingRow label="Theme Mode" htmlFor="messenger-theme-mode">
          <select
            id="messenger-theme-mode"
            value={formState.themeMode}
            onChange={(event) =>
              updateField(
                "themeMode",
                event.target.value as MessengerSettingsFormState["themeMode"]
              )
            }
            className={`${selectClassName} sm:w-44`}
          >
            <option value="system">System (auto)</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Launcher" headingLevel={3}>
        <SettingRow
          label="Show Launcher"
          description="Display the chat launcher button"
          htmlFor="messenger-show-launcher"
        >
          <Switch
            id="messenger-show-launcher"
            checked={formState.showLauncher}
            onCheckedChange={(checked) => updateField("showLauncher", checked)}
          />
        </SettingRow>

        <div className="space-y-2 px-5 py-4">
          <label className="text-sm font-medium text-foreground" htmlFor="messenger-launcher-icon-url">
            Launcher Icon URL (optional)
          </label>
          <Input
            id="messenger-launcher-icon-url"
            type="url"
            inputMode="url"
            value={formState.launcherIconUrl}
            onChange={(event) => updateField("launcherIconUrl", event.target.value)}
            placeholder="https://example.com/launcher-icon.svg"
            aria-invalid={!launcherIconUrlValid}
            aria-describedby="messenger-launcher-icon-url-hint"
          />
          <p
            id="messenger-launcher-icon-url-hint"
            className={`text-xs ${launcherIconUrlValid ? "text-muted-foreground" : "text-destructive"}`}
          >
            {launcherIconUrlValid
              ? "Image shown in the launcher instead of the chat icon. Leave empty for the default icon."
              : "Enter a full http(s) address, for example https://example.com/icon.svg."}
          </p>
        </div>

        <div className="grid gap-4 px-5 py-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="messenger-launcher-position">
              Position
            </label>
            <select
              id="messenger-launcher-position"
              value={formState.launcherPosition}
              onChange={(event) =>
                updateField(
                  "launcherPosition",
                  event.target.value as MessengerSettingsFormState["launcherPosition"]
                )
              }
              className={selectClassName}
            >
              <option value="right">Right</option>
              <option value="left">Left</option>
            </select>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="messenger-side-spacing">
              Side Spacing
            </label>
            <Input
              id="messenger-side-spacing"
              type="number"
              value={formState.launcherSideSpacing}
              onChange={(event) => updateField("launcherSideSpacing", Number(event.target.value))}
              min={0}
              max={100}
            />
          </div>
        </div>

        <div className="space-y-2 px-5 py-4">
          <label className="text-sm font-medium text-foreground" htmlFor="messenger-bottom-spacing">
            Bottom Spacing: {formState.launcherBottomSpacing}px
          </label>
          <Slider
            id="messenger-bottom-spacing"
            min={0}
            max={100}
            value={[formState.launcherBottomSpacing]}
            onValueChange={([value]) => updateField("launcherBottomSpacing", value ?? 0)}
            thumbLabel="Bottom spacing"
          />
        </div>
      </SettingGroup>

      <SettingGroup title="Content" headingLevel={3}>
        <div className="space-y-2 px-5 py-4">
          <label className="text-sm font-medium text-foreground" htmlFor="messenger-welcome-message">
            Welcome Message
          </label>
          <Textarea
            id="messenger-welcome-message"
            value={formState.welcomeMessage}
            onChange={(event) => updateField("welcomeMessage", event.target.value)}
            placeholder="Hi there! How can we help you today?"
            maxLength={500}
            className="min-h-[80px] border-border bg-surface text-foreground"
          />
          <p className="text-right text-xs text-muted-foreground">
            {formState.welcomeMessage.length}/500
          </p>
        </div>

        <div className="space-y-2 px-5 py-4">
          <label className="text-sm font-medium text-foreground" htmlFor="messenger-team-introduction">
            Team Introduction (optional)
          </label>
          <Input
            id="messenger-team-introduction"
            value={formState.teamIntroduction}
            onChange={(event) => updateField("teamIntroduction", event.target.value)}
            placeholder="We typically reply within a few minutes"
          />
        </div>

        <SettingRow
          label="Show Teammate Avatars"
          description="Display team member photos in chat"
          htmlFor="messenger-show-avatars"
        >
          <Switch
            id="messenger-show-avatars"
            checked={formState.showTeammateAvatars}
            onCheckedChange={(checked) => updateField("showTeammateAvatars", checked)}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Languages" headingLevel={3}>
        <div className="space-y-4 px-5 py-4">
          <div className="flex flex-wrap gap-2">
            {SUPPORTED_LANGUAGES.map((language) => {
              const selected = formState.supportedLanguages.includes(language.code);
              return (
                <button
                  key={language.code}
                  type="button"
                  onClick={() => handleToggleLanguage(language.code)}
                  className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-foreground hover:bg-surface-2"
                  }`}
                >
                  {language.name}
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="messenger-default-language">
              Default Language
            </label>
            <select
              id="messenger-default-language"
              value={formState.defaultLanguage}
              onChange={(event) => updateField("defaultLanguage", event.target.value)}
              className={selectClassName}
            >
              {formState.supportedLanguages.map((code) => (
                <option key={code} value={code}>
                  {SUPPORTED_LANGUAGES.find((language) => language.code === code)?.name ?? code}
                </option>
              ))}
            </select>
          </div>
        </div>
      </SettingGroup>

      <SettingGroup title="General" headingLevel={3}>
        <div className="space-y-2 px-5 py-4">
          <label className="text-sm font-medium text-foreground" htmlFor="messenger-privacy-url">
            Privacy Policy URL
          </label>
          <Input
            id="messenger-privacy-url"
            value={formState.privacyPolicyUrl}
            onChange={(event) => updateField("privacyPolicyUrl", event.target.value)}
            placeholder="https://example.com/privacy"
          />
        </div>

        <SettingRow
          label="Mobile SDK Enabled"
          description="Allow messenger on mobile apps"
          htmlFor="messenger-mobile-enabled"
        >
          <Switch
            id="messenger-mobile-enabled"
            checked={formState.mobileEnabled}
            onCheckedChange={(checked) => updateField("mobileEnabled", checked)}
          />
        </SettingRow>
      </SettingGroup>

      <Button onClick={onSave} disabled={isSaving} className="w-full">
        {isSaving ? "Saving..." : "Save Messenger Settings"}
      </Button>
    </div>
  );
}
