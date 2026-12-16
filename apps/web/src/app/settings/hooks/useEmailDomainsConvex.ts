"use client";

import type { Id } from "@answel/convex/dataModel";
import type { CheckoutAnalyticsContext } from "@answel/web-shared/analytics";
import {
  useWebAction,
  useWebMutation,
  useWebQuery,
  webActionRef,
  webMutationRef,
  webQueryRef,
} from "@/lib/convex/hooks";

export type EmailDomainStatus =
  | "not_started"
  | "pending"
  | "verified"
  | "failed"
  | "temporary_failure";

export type EmailDomainRecord = {
  record: string;
  type: string;
  name: string;
  value: string;
  ttl?: string;
  priority?: number;
  status: string;
};

export type EmailDomainsSettings = {
  domains: Array<{
    _id: Id<"emailSendingDomains">;
    domain: string;
    status: EmailDomainStatus;
    records: EmailDomainRecord[];
    lastCheckedAt: number | null;
  }>;
  sender: { fromName: string; fromEmail: string; verified: boolean } | null;
  allowance: EmailUsage;
};

/** Campaign and series e-mails of the running period, and prepaid packs (#184). */
export type EmailUsage = {
  periodStart: number;
  periodEnd: number;
  used: number;
  included: number;
  packCredits: number;
  packCreditsExpireAt: number | null;
  credits: number;
  cap: number;
  remaining: number;
  packsAllowed: boolean;
  trialWithoutCard: boolean;
};

export type EmailPackOffer = {
  canBuy: boolean;
  currency: "eur" | "usd" | null;
  packs: { key: string; emails: number; amount: number }[];
  validityMonths: number;
  euroBillingCountries: readonly string[];
};

type WorkspaceArgs = { workspaceId: Id<"workspaces"> };
type DomainArgs = WorkspaceArgs & { domainId: Id<"emailSendingDomains"> };

const SETTINGS_REF = webQueryRef<WorkspaceArgs, EmailDomainsSettings>("emailDomains:getSettings");
const ADD_DOMAIN_REF = webActionRef<WorkspaceArgs & { domain: string }, Id<"emailSendingDomains">>(
  "emailDomains:addDomain"
);
const VERIFY_DOMAIN_REF = webActionRef<DomainArgs, EmailDomainStatus>("emailDomains:verifyDomain");
const REMOVE_DOMAIN_REF = webActionRef<DomainArgs, null>("emailDomains:removeDomain");
const SET_SENDER_REF = webMutationRef<
  WorkspaceArgs & { fromName: string; fromEmail: string },
  Id<"emailSenders">
>("emailDomains:setSender");
const PACK_OFFER_REF = webQueryRef<WorkspaceArgs, EmailPackOffer>("billing/emailPacks:getPackOffer");
const CREATE_PACK_CHECKOUT_REF = webActionRef<
  WorkspaceArgs & {
    packKey: string;
    billingCountry?: string;
    analytics?: CheckoutAnalyticsContext;
  },
  { url: string }
>("billing/stripe:createEmailPackCheckoutSession");

/** Sending domains and campaign sender of a workspace (#25). */
export function useEmailDomainsConvex(workspaceId: Id<"workspaces">) {
  return {
    settings: useWebQuery(SETTINGS_REF, { workspaceId }),
    addDomain: useWebAction(ADD_DOMAIN_REF),
    verifyDomain: useWebAction(VERIFY_DOMAIN_REF),
    removeDomain: useWebAction(REMOVE_DOMAIN_REF),
    setSender: useWebMutation(SET_SENDER_REF),
    packOffer: useWebQuery(PACK_OFFER_REF, { workspaceId }),
    createPackCheckout: useWebAction(CREATE_PACK_CHECKOUT_REF),
  };
}
