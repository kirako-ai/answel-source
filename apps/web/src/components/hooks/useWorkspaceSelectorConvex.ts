"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, webMutationRef } from "@/lib/convex/hooks";

type CreateWorkspaceArgs = {
  name: string;
};

type RenameWorkspaceArgs = {
  workspaceId: Id<"workspaces">;
  name: string;
};

type GenerateLogoUploadUrlArgs = {
  workspaceId: Id<"workspaces">;
};

type UpdateWorkspaceLogoArgs = {
  workspaceId: Id<"workspaces">;
  logoStorageId?: Id<"_storage">;
  removeLogo?: boolean;
};

const CREATE_WORKSPACE_REF = webMutationRef<CreateWorkspaceArgs, Id<"workspaces">>(
  "workspaces:create"
);

const RENAME_WORKSPACE_REF = webMutationRef<
  RenameWorkspaceArgs,
  { _id: Id<"workspaces">; name: string }
>("workspaces:rename");

const GENERATE_LOGO_UPLOAD_URL_REF = webMutationRef<GenerateLogoUploadUrlArgs, string>(
  "workspaces:generateLogoUploadUrl"
);

const UPDATE_WORKSPACE_LOGO_REF = webMutationRef<
  UpdateWorkspaceLogoArgs,
  { _id: Id<"workspaces">; logoUrl?: string }
>("workspaces:updateLogo");

export function useWorkspaceSelectorConvex() {
  return {
    createWorkspace: useWebMutation(CREATE_WORKSPACE_REF),
    renameWorkspace: useWebMutation(RENAME_WORKSPACE_REF),
    generateLogoUploadUrl: useWebMutation(GENERATE_LOGO_UPLOAD_URL_REF),
    updateWorkspaceLogo: useWebMutation(UPDATE_WORKSPACE_LOGO_REF),
  };
}
