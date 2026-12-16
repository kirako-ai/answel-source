"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  toast,
} from "@answel/ui";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import { useAuthOptional } from "@/contexts/AuthContext";
import { getPersonInitials } from "@/lib/personIdentity";
import { DeleteAccountSection } from "./DeleteAccountSection";
import { useUserProfileConvex } from "./hooks/useUserProfileConvex";

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

interface UserProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function UserProfileDialog({
  open,
  onOpenChange,
}: UserProfileDialogProps): React.JSX.Element {
  const auth = useAuthOptional();
  const user = auth?.user ?? null;
  const { generateAvatarUploadUrl, updateMyProfile } = useUserProfileConvex();

  const [name, setName] = useState(user?.name ?? "");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setName(user?.name ?? "");
      setError(null);
      setNotice(null);
    }
  }, [open, user?.name]);

  const avatarUrl = user?.avatarUrl ?? user?.image ?? null;
  const initials = getPersonInitials({ name: name || user?.name, email: user?.email });

  const handlePhotoSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setError("Unsupported image format. Please choose a PNG, JPEG, WEBP, GIF, or AVIF image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError("Photo is too large. Maximum size is 2 MB.");
      return;
    }

    setError(null);
    setNotice(null);
    setUploadingPhoto(true);
    try {
      const uploadUrl = await generateAvatarUploadUrl({});
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error("Could not upload the photo. Please try again.");
      }
      const { storageId } = (await uploadResponse.json()) as { storageId?: Id<"_storage"> };
      if (!storageId) {
        throw new Error("Upload succeeded but returned no file ID.");
      }
      await updateMyProfile({ avatarStorageId: storageId });
      setNotice("Profile photo updated.");
      toast.success("Profile photo updated");
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not update profile photo. Please try again."));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    setError(null);
    setNotice(null);
    setUploadingPhoto(true);
    try {
      await updateMyProfile({ removeAvatar: true });
      setNotice("Profile photo removed.");
      toast.info("Profile photo removed");
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not remove profile photo. Please try again."));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Display name cannot be empty.");
      return;
    }

    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await updateMyProfile({ name: trimmed });
      toast.success("Profile updated");
      onOpenChange(false);
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not save profile. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Profile</DialogTitle>
          <DialogDescription>
            Update your name and profile photo shown in the inbox and across your workspace.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(event) => void handleSave(event)} className="space-y-5">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <Alert variant="success">
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          )}

          <div className="flex items-center gap-4">
            <div className="relative h-16 w-16 shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={user?.name ?? user?.email ?? "Profile"}
                  className="h-16 w-16 rounded-full object-cover ring-1 ring-border-strong"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 font-mono text-lg font-semibold uppercase text-primary ring-1 ring-primary/30">
                  {initials}
                </span>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                  onChange={(event) => void handlePhotoSelect(event)}
                  className="hidden"
                  data-testid="profile-avatar-file-input"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  {avatarUrl ? "Change photo" : "Upload photo"}
                </Button>
                {avatarUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={uploadingPhoto}
                    onClick={() => void handleRemovePhoto()}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">PNG, JPG, WEBP or GIF. Max 2 MB.</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-display-name" className="text-xs font-medium text-foreground">
              Display name
            </label>
            <Input
              id="profile-display-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              maxLength={100}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-email" className="text-xs font-medium text-muted-foreground">
              Email
            </label>
            <Input id="profile-email" value={user?.email ?? ""} disabled />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving || uploadingPhoto}>
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </form>

        <DeleteAccountSection />
      </DialogContent>
    </Dialog>
  );
}
