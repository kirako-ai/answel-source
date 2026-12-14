"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { appConfirm } from "@/lib/appConfirm";
import { AppLayout } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { Button, Input } from "@answel/ui";
import { ArrowLeft, Save, Send, Eye, BarChart3, Pause, Play } from "lucide-react";
import { getErrorMessage } from "@answel/web-shared";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "@/contexts/AuthContext";
import { AudienceRuleBuilder, type AudienceRule } from "@/components/AudienceRuleBuilder";
import { sanitizeHtml } from "@/lib/sanitizeHtml";
import { useEmailCampaignEditorConvex } from "../../hooks/useEmailCampaignEditorConvex";
import {
  EmailCampaignPreparationNotice,
  getEmailCampaignPreparation,
  useNow,
} from "../../emailCampaignPreparation";

function EmailCampaignEditor() {
  const params = useParams();
  const router = useRouter();
  const campaignId = params.id as Id<"emailCampaigns">;
  const { activeWorkspace } = useAuth();
  const {
    campaign,
    eventNames,
    sendCampaign,
    pauseCampaign,
    resumeCampaign,
    emailSettings,
    stats,
    updateCampaign,
  } = useEmailCampaignEditorConvex(campaignId, activeWorkspace?._id);
  const [actionError, setActionError] = useState<string | null>(null);
  const now = useNow(campaign?.status === "draft" && Boolean(campaign.audienceBuild));
  const preparation = getEmailCampaignPreparation(campaign, now);
  // While the audience is built, the server refuses edits and a second send: no action to offer,
  // except to take up a build that stopped
  const locked = preparation !== null;

  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [content, setContent] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [audienceRules, setAudienceRules] = useState<AudienceRule | null>(null);

  useEffect(() => {
    if (campaign) {
      setName(campaign.name);
      setSubject(campaign.subject);
      setPreviewText(campaign.previewText || "");
      setContent(campaign.content);
      setAudienceRules((campaign.audienceRules ?? campaign.targeting) as AudienceRule | null);
    }
  }, [campaign]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateCampaign({
        id: campaignId,
        name,
        subject,
        previewText: previewText || undefined,
        content,
        targeting: audienceRules ?? undefined,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSend = async () => {
    if (!(await appConfirm("Are you sure you want to send this campaign?"))) return;
    setActionError(null);
    try {
      // Send what is on screen (a build to take up again has nothing left to save)
      if (!preparation) await handleSave();
      await sendCampaign({ id: campaignId });
      router.push("/campaigns");
    } catch (error) {
      setActionError(getErrorMessage(error, "The campaign could not be sent."));
    }
  };

  const handlePauseResume = async () => {
    setActionError(null);
    try {
      if (campaign?.status === "paused") {
        await resumeCampaign({ id: campaignId });
      } else {
        await pauseCampaign({ id: campaignId });
      }
    } catch (error) {
      setActionError(getErrorMessage(error, "The campaign could not be updated."));
    }
  };

  const sender = emailSettings?.sender ?? null;

  if (!campaign) {
    return (
      <div className="p-8">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="border-b bg-background px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href="/campaigns">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={locked}
              className="text-lg font-semibold border-none p-0 focus:ring-0"
              placeholder="Campaign name"
            />
            <div className="flex items-center gap-2 mt-1">
              <span
                className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full ${
                  campaign.status === "sent"
                    ? "bg-green-100 text-green-800"
                    : campaign.status === "sending"
                      ? "bg-primary/10 text-primary"
                      : campaign.status === "scheduled"
                        ? "bg-yellow-100 text-yellow-800"
                        : "bg-gray-100 text-gray-800"
                }`}
              >
                {preparation ? "preparing" : campaign.status}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowPreview(!showPreview)}>
            <Eye className="h-4 w-4 mr-2" />
            Preview
          </Button>
          <Button variant="outline" onClick={handleSave} disabled={isSaving || locked}>
            <Save className="h-4 w-4 mr-2" />
            {isSaving ? "Saving..." : "Save"}
          </Button>
          {(campaign.status === "sending" ||
            campaign.status === "scheduled" ||
            campaign.status === "paused") && (
            <Button variant="outline" onClick={handlePauseResume}>
              {campaign.status === "paused" ? (
                <Play className="h-4 w-4 mr-2" />
              ) : (
                <Pause className="h-4 w-4 mr-2" />
              )}
              {campaign.status === "paused" ? "Resume" : "Pause"}
            </Button>
          )}
          {campaign.status === "draft" && (
            <Button onClick={handleSend} disabled={preparation !== null && !preparation.stalled}>
              <Send className="h-4 w-4 mr-2" />
              {preparation?.stalled ? "Resume preparation" : "Send Campaign"}
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className={`flex-1 p-6 overflow-auto ${showPreview ? "w-1/2" : ""}`}>
          <div className="max-w-2xl mx-auto space-y-6">
            {preparation && <EmailCampaignPreparationNotice preparation={preparation} />}
            {(actionError || campaign.lastError) && (
              <div className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
                {actionError ?? campaign.lastError}
              </div>
            )}

            <div className="text-sm text-gray-600">
              {sender ? (
                <>
                  From: {sender.fromName} &lt;{sender.fromEmail}&gt;
                  {!sender.verified && " (domain not verified)"}
                </>
              ) : (
                <>No sender yet.</>
              )}{" "}
              <Link href="/settings" className="underline">
                Email domains settings
              </Link>
            </div>

            <fieldset disabled={locked} className="space-y-6 min-w-0 border-0 p-0 m-0">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Subject Line</label>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Enter email subject"
                className="text-lg"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Preview Text</label>
              <Input
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                placeholder="Text shown in email preview (optional)"
              />
              <p className="text-xs text-gray-500 mt-1">
                This text appears after the subject line in email clients
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email Content</label>
              <div className="border rounded-lg overflow-hidden">
                <div className="bg-gray-50 border-b px-3 py-2 flex gap-2">
                  <button
                    className="px-2 py-1 text-sm hover:bg-gray-200 rounded"
                    onClick={() => setContent(content + "<h1>Heading</h1>")}
                  >
                    H1
                  </button>
                  <button
                    className="px-2 py-1 text-sm hover:bg-gray-200 rounded"
                    onClick={() => setContent(content + "<p>Paragraph</p>")}
                  >
                    P
                  </button>
                  <button
                    className="px-2 py-1 text-sm hover:bg-gray-200 rounded font-bold"
                    onClick={() => setContent(content + "<strong>Bold</strong>")}
                  >
                    B
                  </button>
                  <button
                    className="px-2 py-1 text-sm hover:bg-gray-200 rounded"
                    onClick={() => setContent(content + '<a href="">Link</a>')}
                  >
                    Link
                  </button>
                  <button
                    className="px-2 py-1 text-sm hover:bg-gray-200 rounded"
                    onClick={() => setContent(content + "{{user.name}}")}
                  >
                    {"{{name}}"}
                  </button>
                </div>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full h-64 p-4 font-mono text-sm focus:outline-none resize-none"
                  placeholder="<p>Hello {{user.name}},</p>&#10;&#10;<p>Your email content here...</p>"
                />
              </div>
            </div>

            <div className="bg-background border rounded-lg p-6">
              <h3 className="font-medium mb-4">Audience Targeting</h3>
              <p className="text-sm text-gray-500 mb-4">
                Target specific users based on their properties, custom attributes, or behavior.
              </p>
              <AudienceRuleBuilder
                value={audienceRules}
                onChange={setAudienceRules}
                eventNames={eventNames ?? []}
                workspaceId={activeWorkspace?._id}
              />
            </div>
            </fieldset>

            {campaign.status !== "draft" && stats && (
              <div className="bg-background border rounded-lg p-6">
                <h3 className="font-medium mb-4 flex items-center gap-2">
                  <BarChart3 className="h-5 w-5" />
                  Campaign Analytics
                </h3>
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { label: "Recipients", value: stats.total },
                    { label: "Sent", value: stats.sent },
                    { label: "Delivered", value: stats.delivered },
                    { label: "Bounced", value: stats.bounced },
                    { label: "Complaints", value: stats.complained },
                    { label: "Unsubscribed", value: stats.unsubscribed },
                  ].map((item) => (
                    <div key={item.label} className="text-center p-4 bg-gray-50 rounded-lg">
                      <div className="text-2xl font-bold">{item.value}</div>
                      <div className="text-sm text-gray-500">{item.label}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-xs text-gray-500">
                  {stats.pending > 0 && `${stats.pending} waiting to be sent. `}
                  {stats.failed > 0 && `${stats.failed} rejected by the e-mail service. `}
                  {stats.skipped > 0 &&
                    `${stats.skipped} not sent (unsubscribed, invalid address or monthly limit). `}
                  Opens and clicks are not tracked.
                </p>
              </div>
            )}
          </div>
        </div>

        {showPreview && (
          <div className="w-1/2 border-l bg-gray-100 p-6 overflow-auto">
            <div className="max-w-lg mx-auto bg-background rounded-lg shadow-lg overflow-hidden">
              <div className="bg-foreground text-background px-4 py-2 text-sm">
                <div className="font-medium">{subject || "No subject"}</div>
                <div className="text-gray-400 text-xs">{previewText || "Preview text..."}</div>
              </div>
              <div className="p-6">
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(content || "<p>Email content preview</p>"),
                  }}
                />
                <p className="mt-8 text-xs text-gray-400">
                  You received this e-mail from {activeWorkspace?.name}.{" "}
                  <span className="underline">Unsubscribe</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function EmailCampaignPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="campaigns">
        <EmailCampaignEditor />
      </PermissionGate>
    </AppLayout>
  );
}
