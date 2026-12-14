"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

export type WorkspaceExportStep = { table?: string; cursor: string | null };

type ExportPageArgs = {
  workspaceId: Id<"workspaces">;
  table?: string;
  paginationOpts: { numItems: number; cursor: string | null };
};

type ExportPage = {
  table: string;
  rows: unknown[];
  continueCursor: string;
  isDone: boolean;
  nextTable: string | null;
};

const EXPORT_WORKSPACE_PAGE_REF = webQueryRef<ExportPageArgs, ExportPage>(
  "privacy:exportWorkspaceDataPage"
);
const DELETE_WORKSPACE_REF = webMutationRef<
  { workspaceId: Id<"workspaces">; confirmName: string },
  { jobId: string }
>("privacy:deleteWorkspace");

/** Workspace export, one page at a time while `step` is set, and workspace deletion (#60). */
export function useWorkspaceDataConvex(
  workspaceId: Id<"workspaces">,
  step: WorkspaceExportStep | null
) {
  return {
    exportPage: useWebQuery(
      EXPORT_WORKSPACE_PAGE_REF,
      step
        ? { workspaceId, table: step.table, paginationOpts: { numItems: 50, cursor: step.cursor } }
        : "skip"
    ),
    deleteWorkspace: useWebMutation(DELETE_WORKSPACE_REF),
  };
}
