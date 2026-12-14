"use client";

import { useEffect, useState } from "react";
import { Button, Input, SettingGroup, cn } from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { ExternalLink, Globe } from "lucide-react";
import { buildPublicHelpCenterUrl } from "@/lib/helpCenter/routing";
import { useHelpCenterAddressConvex } from "./hooks/useHelpCenterAddressConvex";
import { HelpCenterCustomDomainField } from "./HelpCenterCustomDomainField";

type HelpCenterLanguage = "en" | "fr" | "es" | "de";

const HELP_CENTER_LANGUAGE_OPTIONS: Array<{ value: HelpCenterLanguage; label: string }> = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "es", label: "Spanish" },
  { value: "de", label: "German" },
];

const selectClassName =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground sm:w-auto sm:min-w-[11rem]";

interface HelpCenterAccessSectionProps {
  workspaceId: Id<"workspaces">;
  helpCenterSlug?: string;
  helpCenterDefaultLanguage?: HelpCenterLanguage;
  policy: "public" | "restricted";
  setPolicy: (policy: "public" | "restricted") => void;
  isSaving: boolean;
  onSave: () => Promise<void>;
}

function HelpCenterAddressField({
  workspaceId,
  helpCenterSlug,
}: {
  workspaceId: Id<"workspaces">;
  helpCenterSlug?: string;
}): React.JSX.Element {
  const { updateHelpCenterSlug } = useHelpCenterAddressConvex();
  const [slug, setSlug] = useState(helpCenterSlug ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSlug(helpCenterSlug ?? "");
  }, [helpCenterSlug]);

  const normalizedSlug = slug.trim().toLowerCase();
  const hasChanges = normalizedSlug !== (helpCenterSlug ?? "");
  const publicUrl = helpCenterSlug ? buildPublicHelpCenterUrl(helpCenterSlug) : null;
  const addressPrefix = buildPublicHelpCenterUrl("").replace(/\/$/, "");

  const handleSave = async () => {
    setError(null);
    setIsSaving(true);
    try {
      const saved = await updateHelpCenterSlug({ workspaceId, slug: normalizedSlug });
      setSlug(saved);
    } catch (saveError) {
      setError(getErrorMessage(saveError, "Failed to save the Help Center address."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-2 px-5 py-4">
      <label htmlFor="help-center-slug" className="text-sm font-medium text-foreground">
        Public address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span className="whitespace-nowrap text-sm text-muted-foreground">{addressPrefix}/</span>
        <Input
          id="help-center-slug"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          placeholder="your-company"
          maxLength={48}
          autoComplete="off"
          spellCheck={false}
          data-testid="help-center-slug-input"
        />
        <Button
          variant="outline"
          onClick={() => void handleSave()}
          disabled={isSaving || !hasChanges || normalizedSlug.length === 0}
        >
          {isSaving ? "Saving..." : "Save Address"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Lowercase letters, digits and hyphens. Changing it breaks links to the previous address.
      </p>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
      {publicUrl && (
        <a
          href={publicUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          data-testid="help-center-public-url"
        >
          {publicUrl}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
    </div>
  );
}

/**
 * Language the articles are written in (#189). Translations into the other languages are
 * edited from each article.
 */
function HelpCenterDefaultLanguageField({
  workspaceId,
  defaultLanguage,
}: {
  workspaceId: Id<"workspaces">;
  defaultLanguage: HelpCenterLanguage;
}): React.JSX.Element {
  const { updateHelpCenterDefaultLanguage } = useHelpCenterAddressConvex();
  const [language, setLanguage] = useState<HelpCenterLanguage>(defaultLanguage);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage]);

  const handleSave = async () => {
    setError(null);
    setIsSaving(true);
    try {
      await updateHelpCenterDefaultLanguage({ workspaceId, language });
    } catch (saveError) {
      setError(getErrorMessage(saveError, "Failed to save the default language."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-2 px-5 py-4">
      <label htmlFor="help-center-default-language" className="text-sm font-medium text-foreground">
        Default language
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          id="help-center-default-language"
          value={language}
          onChange={(event) => setLanguage(event.target.value as HelpCenterLanguage)}
          className={selectClassName}
          data-testid="help-center-default-language-select"
        >
          {HELP_CENTER_LANGUAGE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          onClick={() => void handleSave()}
          disabled={isSaving || language === defaultLanguage}
        >
          {isSaving ? "Saving..." : "Save Language"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        The language your articles are written in. Translate each article into the other languages
        from its editor: visitors read the version in their language when it exists.
      </p>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function HelpCenterAccessSection({
  workspaceId,
  helpCenterSlug,
  helpCenterDefaultLanguage = "en",
  policy,
  setPolicy,
  isSaving,
  onSave,
}: HelpCenterAccessSectionProps): React.JSX.Element {
  return (
    <SettingGroup
      title="Help Center Access"
      description="Control whether unauthenticated visitors can browse your public Help Center."
      icon={<Globe />}
    >
      <HelpCenterAddressField workspaceId={workspaceId} helpCenterSlug={helpCenterSlug} />
      <HelpCenterDefaultLanguageField
        workspaceId={workspaceId}
        defaultLanguage={helpCenterDefaultLanguage}
      />
      <div className="px-5 py-4">
        <HelpCenterCustomDomainField workspaceId={workspaceId} />
      </div>

      <div className="space-y-4 px-5 py-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setPolicy("public")}
            className={cn(
              "h-9 flex-1 rounded-lg border text-sm font-medium transition-colors",
              policy === "public"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface text-foreground hover:bg-surface-2"
            )}
          >
            Public
          </button>
          <button
            type="button"
            onClick={() => setPolicy("restricted")}
            className={cn(
              "h-9 flex-1 rounded-lg border text-sm font-medium transition-colors",
              policy === "restricted"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface text-foreground hover:bg-surface-2"
            )}
          >
            Restricted
          </button>
        </div>

        <p className="text-xs text-muted-foreground">
          {policy === "public"
            ? "Anyone with the link can browse published help collections and articles. Search engines can index them."
            : "The public address shows no content and search engines do not index it. Workspace members preview it from the app."}
        </p>

        <Button onClick={() => void onSave()} disabled={isSaving}>
          {isSaving ? "Saving..." : "Save Access Policy"}
        </Button>
      </div>
    </SettingGroup>
  );
}
