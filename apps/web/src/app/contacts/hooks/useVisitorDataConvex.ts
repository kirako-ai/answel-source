"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebMutation, useWebQuery, webMutationRef, webQueryRef } from "@/lib/convex/hooks";

type VisitorArgs = { visitorId: Id<"visitors"> };

const EXPORT_VISITOR_DATA_REF = webQueryRef<VisitorArgs, Record<string, unknown>>(
  "privacy:exportVisitorData"
);
const DELETE_VISITOR_DATA_REF = webMutationRef<VisitorArgs, { jobId: string }>(
  "privacy:deleteVisitorData"
);

/** Export and deletion of one visitor's data (#60). The export loads only once requested. */
export function useVisitorDataConvex(visitorId: Id<"visitors">, exportRequested: boolean) {
  return {
    exportedData: useWebQuery(EXPORT_VISITOR_DATA_REF, exportRequested ? { visitorId } : "skip"),
    deleteVisitorData: useWebMutation(DELETE_VISITOR_DATA_REF),
  };
}
