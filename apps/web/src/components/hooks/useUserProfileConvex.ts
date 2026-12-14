"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, webMutationRef } from "@/lib/convex/hooks";

type UpdateMyProfileArgs = {
  name?: string;
  avatarStorageId?: Id<"_storage">;
  removeAvatar?: boolean;
};

type UpdatedProfileResult = {
  _id: Id<"users">;
  email?: string;
  name?: string;
  avatarUrl?: string;
  image?: string;
};

const GENERATE_AVATAR_UPLOAD_URL_REF = webMutationRef<Record<string, never>, string>(
  "auth:generateAvatarUploadUrl"
);

const UPDATE_MY_PROFILE_REF = webMutationRef<UpdateMyProfileArgs, UpdatedProfileResult>(
  "auth:updateMyProfile"
);

export function useUserProfileConvex() {
  return {
    generateAvatarUploadUrl: useWebMutation(GENERATE_AVATAR_UPLOAD_URL_REF),
    updateMyProfile: useWebMutation(UPDATE_MY_PROFILE_REF),
  };
}
