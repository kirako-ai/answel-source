"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, webMutationRef } from "@/lib/convex/hooks";

type UpdateHelpCenterSlugArgs = {
  workspaceId: Id<"workspaces">;
  slug: string;
};

const UPDATE_HELP_CENTER_SLUG_REF = webMutationRef<UpdateHelpCenterSlugArgs, string>(
  "workspaces:updateHelpCenterSlug"
);

type UpdateHelpCenterDefaultLanguageArgs = {
  workspaceId: Id<"workspaces">;
  language: "en" | "fr" | "es" | "de";
};

const UPDATE_HELP_CENTER_DEFAULT_LANGUAGE_REF = webMutationRef<
  UpdateHelpCenterDefaultLanguageArgs,
  string
>("workspaces:updateHelpCenterDefaultLanguage");

export function useHelpCenterAddressConvex() {
  return {
    updateHelpCenterSlug: useWebMutation(UPDATE_HELP_CENTER_SLUG_REF),
    updateHelpCenterDefaultLanguage: useWebMutation(UPDATE_HELP_CENTER_DEFAULT_LANGUAGE_REF),
  };
}
