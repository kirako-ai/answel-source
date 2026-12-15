"use client";

import type { Id } from "@answel/convex/dataModel";
import type { EmailCampaignLanguage } from "@answel/types";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";
import {
  useWebMutation,
  useWebQuery,
  webMutationRef,
  webQueryRef,
} from "@/lib/convex/hooks";

type WorkspaceArgs = {
  workspaceId: Id<"workspaces">;
};

type CampaignArgs = {
  id: Id<"emailCampaigns">;
};

type UpdateCampaignArgs = {
  id: Id<"emailCampaigns">;
  name?: string;
  subject?: string;
  previewText?: string;
  content?: string;
  language?: EmailCampaignLanguage | null;
  templateId?: Id<"emailTemplates">;
  senderId?: Id<"users">;
  targeting?: AudienceRule;
  schedule?: {
    type: "immediate" | "scheduled";
    scheduledAt?: number;
    timezone?: string;
  };
};

type PreviewSendArgs = {
  workspaceId: Id<"workspaces">;
  targeting?: AudienceRule;
};

export type EmailCampaignSendPreview = {
  recipientCount: number;
  truncated: boolean;
  sender: { fromName: string; fromEmail: string; verified: boolean } | null;
  credits: {
    remaining: number;
    included: number;
    used: number;
    packCredits: number;
    cap: number;
  };
};

const CAMPAIGN_QUERY_REF = webQueryRef<
  CampaignArgs,
  {
    _id: Id<"emailCampaigns">;
    name: string;
    subject: string;
    previewText?: string;
    content: string;
    language?: EmailCampaignLanguage;
    status: string;
    lastError?: string;
    // Set while the audience of a large campaign is built page by page (#287)
    audienceBuild?: { count: number; updatedAt: number } | null;
    audienceRules?: AudienceRule | null;
    targeting?: AudienceRule | null;
  } | null
>("emailCampaigns:get");
const CAMPAIGN_STATS_QUERY_REF = webQueryRef<
  CampaignArgs,
  {
    total: number;
    pending: number;
    sent: number;
    delivered: number;
    bounced: number;
    complained: number;
    unsubscribed: number;
    failed: number;
    skipped: number;
    deliveryRate: number;
    bounceRate: number;
    lastError: string | null;
  }
>("emailCampaigns:getStats");
const PAUSE_CAMPAIGN_REF = webMutationRef<CampaignArgs, null>("emailCampaigns:pause");
const RESUME_CAMPAIGN_REF = webMutationRef<CampaignArgs, null>("emailCampaigns:resume");
const EMAIL_SENDER_QUERY_REF = webQueryRef<
  WorkspaceArgs,
  { sender: { fromName: string; fromEmail: string; verified: boolean } | null }
>("emailDomains:getSettings");
const EVENT_NAMES_QUERY_REF = webQueryRef<WorkspaceArgs, string[]>("events:getDistinctNames");
const UPDATE_CAMPAIGN_REF = webMutationRef<UpdateCampaignArgs, Id<"emailCampaigns">>(
  "emailCampaigns:update"
);
const SEND_CAMPAIGN_REF = webMutationRef<
  { id: Id<"emailCampaigns"> },
  { recipientCount: number; preparing: boolean }
>("emailCampaigns:send");
const PREVIEW_SEND_QUERY_REF = webQueryRef<PreviewSendArgs, EmailCampaignSendPreview>(
  "emailCampaigns:previewSend"
);

export function useEmailCampaignEditorConvex(
  campaignId: Id<"emailCampaigns">,
  workspaceId?: Id<"workspaces"> | null,
  previewSendOptions?: { enabled: boolean; targeting?: AudienceRule | null }
) {
  const previewArgs =
    workspaceId && previewSendOptions?.enabled
      ? {
          workspaceId,
          ...(previewSendOptions.targeting ? { targeting: previewSendOptions.targeting } : {}),
        }
      : "skip";

  return {
    campaign: useWebQuery(CAMPAIGN_QUERY_REF, { id: campaignId }),
    eventNames: useWebQuery(EVENT_NAMES_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    sendCampaign: useWebMutation(SEND_CAMPAIGN_REF),
    pauseCampaign: useWebMutation(PAUSE_CAMPAIGN_REF),
    resumeCampaign: useWebMutation(RESUME_CAMPAIGN_REF),
    emailSettings: useWebQuery(EMAIL_SENDER_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    sendPreview: useWebQuery(PREVIEW_SEND_QUERY_REF, previewArgs),
    stats: useWebQuery(CAMPAIGN_STATS_QUERY_REF, { id: campaignId }),
    updateCampaign: useWebMutation(UPDATE_CAMPAIGN_REF),
  };
}
