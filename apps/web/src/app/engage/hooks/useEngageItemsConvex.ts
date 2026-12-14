"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebQuery, webQueryRef } from "@/lib/convex/hooks";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

type NamedItem = {
  _id: string;
  name: string;
  status?: string;
  createdAt?: number;
};

const OUTBOUND_LIST_REF = webQueryRef<WorkspaceArgs, Array<NamedItem & { type: string }>>(
  "outboundMessages:list"
);
const EMAIL_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("emailCampaigns:list");
const PUSH_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("pushCampaigns:list");
const CAROUSELS_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("carousels:list");
const SERIES_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("series:list");
const TOURS_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("tours:list");
const TOOLTIPS_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("tooltips:list");
const CHECKLISTS_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("checklists:list");
const SURVEYS_LIST_REF = webQueryRef<WorkspaceArgs, NamedItem[]>("surveys:list");

export function useEngageItemsConvex(workspaceId?: Id<"workspaces"> | null) {
  const args = workspaceId ? { workspaceId } : "skip";
  return {
    carousels: useWebQuery(CAROUSELS_LIST_REF, args),
    checklists: useWebQuery(CHECKLISTS_LIST_REF, args),
    emailCampaigns: useWebQuery(EMAIL_LIST_REF, args),
    outbound: useWebQuery(OUTBOUND_LIST_REF, args),
    pushCampaigns: useWebQuery(PUSH_LIST_REF, args),
    series: useWebQuery(SERIES_LIST_REF, args),
    surveys: useWebQuery(SURVEYS_LIST_REF, args),
    tooltips: useWebQuery(TOOLTIPS_LIST_REF, args),
    tours: useWebQuery(TOURS_LIST_REF, args),
  };
}
