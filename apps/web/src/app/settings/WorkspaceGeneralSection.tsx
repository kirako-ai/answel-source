"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Building2, Check, Copy, ImagePlus, Layers } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  SettingGroup,
  SettingRow,
  toast,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useAuth } from "@/contexts/AuthContext";
import { useWorkspaceSelectorConvex } from "@/components/hooks/useWorkspaceSelectorConvex";

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";

interface WorkspaceGeneralSectionProps {
  workspaceId: Id<"workspaces">;
  workspaceName: string;
  isAdmin: boolean;
  copied: boolean;
  onCopyWorkspaceId: () => void;
}

export function WorkspaceGeneralSection({
  workspaceId,
  workspaceName,
  isAdmin,
  copied,
  onCopyWorkspaceId,
}: WorkspaceGeneralSectionProps): React.JSX.Element {
  const { renameWorkspace, generateLogoUploadUrl, updateWorkspaceLogo } =
    useWorkspaceSelectorConvex();
  const { activeWorkspace } = useAuth();
  const logoUrl = activeWorkspace?.logoUrl;
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [name, setName] = useState(workspaceName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setName(workspaceName);
  }, [workspaceName]);

  const trimmed = name.trim();
  const dirty = trimmed.length > 0 && trimmed !== workspaceName.trim();

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dirty || !isAdmin) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await renameWorkspace({ workspaceId, name: trimmed });
      setSaved(true);
      toast.success("Workspace name updated");
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not rename the workspace. Try again."));
    } finally {
      setSaving(false);
    }
  };

  const handleLogoFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !isAdmin) return;
    if (!LOGO_ACCEPT.split(",").includes(file.type)) {
      toast.error("Unsupported file type", "Use a PNG, JPG, WEBP, GIF or SVG image.");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error("Logo is too large", "The maximum size is 2 MB.");
      return;
    }
    setLogoBusy(true);
    try {
      const uploadUrl = await generateLogoUploadUrl({ workspaceId });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) {
        throw new Error("Upload failed");
      }
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      await updateWorkspaceLogo({ workspaceId, logoStorageId: storageId });
      toast.success("Workspace logo updated");
    } catch (caught) {
      toast.error("Could not update the logo", getErrorMessage(caught, "Try again."));
    } finally {
      setLogoBusy(false);
    }
  };

  const handleLogoRemove = async () => {
    if (!isAdmin) return;
    setLogoBusy(true);
    try {
      await updateWorkspaceLogo({ workspaceId, removeLogo: true });
      toast.success("Workspace logo removed");
    } catch (caught) {
      toast.error("Could not remove the logo", getErrorMessage(caught, "Try again."));
    } finally {
      setLogoBusy(false);
    }
  };

  return (
    <SettingGroup
      title="Workspace"
      description="Identity details and identifier used across your team and SDKs."
      icon={<Building2 />}
    >
      {error && (
        <div className="px-5 pt-4">
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      )}
      {saved && (
        <div className="px-5 pt-4">
          <Alert variant="success">
            <AlertDescription>Workspace name updated.</AlertDescription>
          </Alert>
        </div>
      )}

      <SettingRow
        label="Workspace logo"
        description={
          isAdmin
            ? "Shown in the workspace switcher. PNG, JPG, WEBP, GIF or SVG, up to 2 MB."
            : "Only workspace owners and admins can change the logo."
        }
      >
        <div className="flex items-center gap-3" data-testid="workspace-logo-row">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-2 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={workspaceName}
                className="h-full w-full rounded-xl object-cover"
              />
            ) : (
              <Layers className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          {isAdmin && (
            <>
              <input
                ref={logoInputRef}
                type="file"
                accept={LOGO_ACCEPT}
                className="sr-only"
                onChange={(event) => void handleLogoFile(event)}
                aria-label="Workspace logo file"
                data-testid="workspace-logo-input"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={logoBusy}
                onClick={() => logoInputRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4" />
                {logoBusy ? "Uploading..." : logoUrl ? "Change logo" : "Upload logo"}
              </Button>
              {logoUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={logoBusy}
                  onClick={() => void handleLogoRemove()}
                >
                  Remove
                </Button>
              )}
            </>
          )}
        </div>
      </SettingRow>

      <SettingRow
        label="Workspace name"
        htmlFor={isAdmin ? "workspace-name-input" : undefined}
        description={
          isAdmin
            ? "Shown in the workspace switcher, breadcrumbs, and invites."
            : "Only workspace owners and admins can rename this workspace."
        }
      >
        {isAdmin ? (
          <form onSubmit={(event) => void handleRename(event)} className="flex items-center gap-2">
            <Input
              id="workspace-name-input"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (saved) setSaved(false);
              }}
              placeholder="Workspace name"
              maxLength={100}
              className="w-60 sm:w-72"
              data-testid="workspace-name-input"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!dirty || saving}
              data-testid="workspace-name-save"
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </form>
        ) : (
          <span className="text-sm font-medium text-foreground">{workspaceName}</span>
        )}
      </SettingRow>

      <SettingRow
        label="Workspace ID"
        description={
          <>
            Use this ID to configure your widget or SDKs in{" "}
            <Link href="/developers" className="text-primary hover:underline">
              Developers
            </Link>
            .
          </>
        }
      >
        <div className="flex items-center gap-2">
          <code className="max-w-[260px] truncate rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-foreground sm:max-w-[300px]">
            {workspaceId}
          </code>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onCopyWorkspaceId();
              toast.success("Workspace ID copied");
            }}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </SettingRow>
    </SettingGroup>
  );
}
