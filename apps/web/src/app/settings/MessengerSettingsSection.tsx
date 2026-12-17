"use client";

import { useState, useEffect } from "react";
import { Button } from "@answel/ui";
import { normalizeUnknownError, type ErrorFeedbackMessage } from "@answel/web-shared";
import Link from "next/link";
import { Palette, Eye, ExternalLink } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { ErrorFeedbackBanner } from "@/components/ErrorFeedbackBanner";
import { useMessengerSettingsConvex } from "./hooks/useMessengerSettingsConvex";
import { MessengerSettingsFormFields } from "./MessengerSettingsFormFields";
import { MessengerSettingsPreview } from "./MessengerSettingsPreview";
import {
  buildMessengerSettingsMutationInput,
  createMessengerSettingsFormState,
  isValidLauncherIconUrl,
  type MessengerSettingsFormState,
} from "./messengerSettingsForm";

export function MessengerSettingsSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const {
    deleteLogo,
    generateUploadUrl,
    messengerSettings,
    saveLogo,
    upsertSettings,
  } = useMessengerSettingsConvex(workspaceId);

  const [formState, setFormState] = useState<MessengerSettingsFormState>(() =>
    createMessengerSettingsFormState()
  );

  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [errorFeedback, setErrorFeedback] = useState<ErrorFeedbackMessage | null>(null);

  useEffect(() => {
    if (messengerSettings) {
      setFormState(createMessengerSettingsFormState(messengerSettings));
    }
  }, [messengerSettings]);

  const handleSave = async () => {
    if (!workspaceId) return;
    setErrorFeedback(null);
    if (!isValidLauncherIconUrl(formState.launcherIconUrl)) {
      setErrorFeedback({
        message: "Launcher icon URL is not a valid address.",
        nextAction: "Enter a full http(s) address, or leave the field empty.",
      });
      return;
    }
    setIsSaving(true);
    try {
      await upsertSettings(buildMessengerSettingsMutationInput(workspaceId, formState));
    } catch (error) {
      console.error("Failed to save messenger settings:", error);
      setErrorFeedback(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to save messenger settings",
          nextAction: "Review your changes and try again.",
        })
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !workspaceId) return;
    setErrorFeedback(null);

    // Validate file size (max 100KB)
    if (file.size > 100 * 1024) {
      setErrorFeedback({
        message: "Logo must be under 100KB.",
        nextAction: "Choose a smaller PNG or JPG and upload again.",
      });
      return;
    }

    // Validate file type
    if (!file.type.startsWith("image/")) {
      setErrorFeedback({
        message: "Please upload an image file.",
        nextAction: "Use a PNG or JPG logo.",
      });
      return;
    }

    setIsUploadingLogo(true);
    try {
      const uploadUrl = await generateUploadUrl({ workspaceId });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      const { storageId } = await response.json();
      await saveLogo({ workspaceId, storageId });

      const reader = new FileReader();
      reader.onload = () => {
        setFormState((current) => ({
          ...current,
          logoPreview: reader.result as string,
        }));
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error("Failed to upload logo:", error);
      setErrorFeedback(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to upload logo",
          nextAction: "Try again with a valid image file.",
        })
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleDeleteLogo = async () => {
    if (!workspaceId) return;
    setErrorFeedback(null);
    try {
      await deleteLogo({ workspaceId });
      setFormState((current) => ({
        ...current,
        logoPreview: null,
      }));
    } catch (error) {
      console.error("Failed to delete logo:", error);
      setErrorFeedback(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to delete logo",
          nextAction: "Try again in a moment.",
        })
      );
    }
  };

  if (!workspaceId) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground">
            <Palette className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-medium text-foreground">Messenger Customization</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Customize the appearance of your messenger widget and mobile SDK to match your brand.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/widget-preview" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-4 w-4" />
              Live Widget Preview
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowPreview(!showPreview)}>
            <Eye className="h-4 w-4" />
            {showPreview ? "Hide Preview" : "Preview"}
          </Button>
        </div>
      </div>
      {errorFeedback && <ErrorFeedbackBanner feedback={errorFeedback} />}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid lg:grid-cols-12 lg:gap-6">
        <div className={showPreview ? "min-w-0 lg:col-span-7" : "min-w-0 lg:col-span-12"}>
          <MessengerSettingsFormFields
            formState={formState}
            setFormState={setFormState}
            isSaving={isSaving}
            isUploadingLogo={isUploadingLogo}
            onSave={handleSave}
            onLogoUpload={handleLogoUpload}
            onDeleteLogo={handleDeleteLogo}
          />
        </div>

        {showPreview && (
          <div className="min-w-0 lg:col-span-5 lg:sticky lg:top-6">
            <MessengerSettingsPreview formState={formState} workspaceId={workspaceId} />
          </div>
        )}
      </div>
    </div>
  );
}
