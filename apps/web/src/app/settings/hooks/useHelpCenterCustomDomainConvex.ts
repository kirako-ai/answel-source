"use client";

import type { Id } from "@answel/convex/dataModel";
import { useWebAction, useWebQuery, webActionRef, webQueryRef } from "@/lib/convex/hooks";

export type CustomDomainState = "pending" | "active" | "failed";

export type CustomDomainRecord = {
  purpose: "routing" | "ownership" | "certificate";
  type: "CNAME" | "TXT";
  name: string;
  value: string;
};

export type CustomDomainSettings = {
  configured: boolean;
  cnameTarget: string | null;
  domain: {
    _id: Id<"helpCenterCustomDomains">;
    hostname: string;
    state: CustomDomainState;
    status: string;
    sslStatus: string;
    records: CustomDomainRecord[];
    verificationErrors: string[];
    lastCheckedAt: number | null;
    createdAt: number;
    checksUntil: number;
  } | null;
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };
type DomainArgs = WorkspaceArgs & { domainId: Id<"helpCenterCustomDomains"> };

const GET_SETTINGS_REF = webQueryRef<WorkspaceArgs, CustomDomainSettings>(
  "helpCenterDomains:getSettings"
);
const ADD_DOMAIN_REF = webActionRef<
  WorkspaceArgs & { hostname: string },
  Id<"helpCenterCustomDomains">
>("helpCenterDomains:addDomain");
const CHECK_DOMAIN_REF = webActionRef<DomainArgs, CustomDomainState>(
  "helpCenterDomains:checkDomain"
);
const REMOVE_DOMAIN_REF = webActionRef<DomainArgs, void>("helpCenterDomains:removeDomain");

export function useHelpCenterCustomDomainConvex(workspaceId: Id<"workspaces">) {
  return {
    settings: useWebQuery(GET_SETTINGS_REF, { workspaceId }),
    addDomain: useWebAction(ADD_DOMAIN_REF),
    checkDomain: useWebAction(CHECK_DOMAIN_REF),
    removeDomain: useWebAction(REMOVE_DOMAIN_REF),
  };
}
