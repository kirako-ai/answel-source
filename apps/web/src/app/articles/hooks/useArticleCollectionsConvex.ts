"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

export type HelpCenterLanguage = "en" | "fr" | "es" | "de";

/** Name and description of a collection in another language (#189). */
export type CollectionTranslation = {
  language: HelpCenterLanguage;
  name: string;
  description?: string;
};

export type CollectionHierarchyItem = {
  _id: Id<"collections">;
  name: string;
  description?: string;
  translations?: CollectionTranslation[];
  icon?: string;
  parentId?: Id<"collections">;
  articleCount?: number;
  order: number;
};

type CreateCollectionArgs = WorkspaceArgs & {
  name: string;
  description?: string;
  icon?: string;
  parentId?: Id<"collections">;
};

type UpdateCollectionArgs = {
  id: Id<"collections">;
  name: string;
  description?: string;
  icon?: string;
  parentId: Id<"collections"> | null;
  translations?: CollectionTranslation[];
};

type DeleteCollectionArgs = {
  id: Id<"collections">;
};

const LIST_HIERARCHY_QUERY_REF = webQueryRef<WorkspaceArgs, CollectionHierarchyItem[]>(
  "collections:listHierarchy"
);
const CREATE_COLLECTION_REF = webMutationRef<CreateCollectionArgs, Id<"collections">>(
  "collections:create"
);
const UPDATE_COLLECTION_REF = webMutationRef<UpdateCollectionArgs, null>("collections:update");
const DELETE_COLLECTION_REF = webMutationRef<DeleteCollectionArgs, null>("collections:remove");
const WORKSPACE_QUERY_REF = webQueryRef<
  { id: Id<"workspaces"> },
  { helpCenterDefaultLanguage?: HelpCenterLanguage } | null
>("workspaces:get");

export function useArticleCollectionsConvex(workspaceId?: Id<"workspaces"> | null) {
  return {
    collections: useWebQuery(LIST_HIERARCHY_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    workspace: useWebQuery(WORKSPACE_QUERY_REF, workspaceId ? { id: workspaceId } : "skip"),
    createCollection: useWebMutation(CREATE_COLLECTION_REF),
    deleteCollection: useWebMutation(DELETE_COLLECTION_REF),
    updateCollection: useWebMutation(UPDATE_COLLECTION_REF),
  };
}
