"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppLayout } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@answel/ui";
import { ArrowLeft, Save, Send, Eye, BarChart3, Pause, Play } from "lucide-react";
import { getErrorMessage } from "@answel/web-shared";
import {
  EMAIL_CAMPAIGN_LANGUAGES,
  EMAIL_LANGUAGE_LABELS,
  detectEmailLanguage,
  getEmailFooterCopy,
  resolveEmailLanguage,
  type EmailCampaignLanguage,
} from "@answel/types";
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

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function EmailCampaignEditor() {
  const params = useParams();
  const router = useRouter();
  const campaignId = params.id as Id<"emailCampaigns">;
  const { activeWorkspace } = useAuth();
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [content, setContent] = useState("");
  const [language, setLanguage] = useState<EmailCampaignLanguage | "auto">("auto");
  const [showPreview, setShowPreview] = useState(false);
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [audienceRules, setAudienceRules] = useState<AudienceRule | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    campaign,
    eventNames,
    sendCampaign,
    pauseCampaign,
    resumeCampaign,
    emailSettings,
    sendPreview,
    stats,
    updateCampaign,
  } = useEmailCampaignEditorConvex(campaignId, activeWorkspace?._id, {
    enabled: showSendDialog,
    targeting: audienceRules,
  });

  const now = useNow(campaign?.status === "draft" && Boolean(campaign.audienceBuild));
  const preparation = getEmailCampaignPreparation(campaign, now);
  const isSent = campaign?.status === "sent";
  const isAudienceReadOnly = campaign !== null && campaign !== undefined && campaign.status !== "draft";
  // While the audience is built, or once sent, the server refuses edits
  const locked = preparation !== null || isSent;

  useEffect(() => {
    if (campaign) {
      setName(campaign.name);
      setSubject(campaign.subject);
      setPreviewText(campaign.previewText || "");
      setContent(campaign.content);
      setLanguage(campaign.language ?? "auto");
      setAudienceRules((campaign.audienceRules ?? campaign.targeting) as AudienceRule | null);
    }
  }, [campaign]);

  const detectedLanguage = detectEmailLanguage(subject, content);
  const effectiveLanguage = resolveEmailLanguage(
    language === "auto" ? undefined : language,
    subject,
    content
  );
  const footerCopy = getEmailFooterCopy(effectiveLanguage);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateCampaign({
        id: campaignId,
        name,
        subject,
        previewText: previewText || undefined,
        content,
        language: language === "auto" ? null : language,
        targeting: audienceRules ?? undefined,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenSendDialog = () => {
    setActionError(null);
    setShowSendDialog(true);
  };

  const handleConfirmSend = async () => {
    setIsSending(true);
    setActionError(null);
    try {
      // Send what is on screen (a build to take up again has nothing left to save)
      if (!preparation) await handleSave();
      await sendCampaign({ id: campaignId });
      setShowSendDialog(false);
      router.push("/campaigns");
    } catch (error) {
      setShowSendDialog(false);
      setActionError(getErrorMessage(error, "The campaign could not be sent."));
    } finally {
      setIsSending(false);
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

  const sender = sendPreview?.sender ?? emailSettings?.sender ?? null;

  if (!campaign) {
    return (
      <div className="p-8">
        <div className="animate-pulse">
          <div className="h-8 bg-surface-2 rounded w-1/4 mb-4"></div>
          <div className="h-64 bg-surface-2 rounded"></div>
        </div>
      </div>
    );
  }

  const recipientCount = sendPreview?.recipientCount ?? 0;
  const creditsRemaining = sendPreview?.credits.remaining ?? 0;
  const creditsAfterSend = Math.max(0, creditsRemaining - recipientCount);
  const exceedsCredits = Boolean(sendPreview && recipientCount > creditsRemaining);

  return (
    <div className="h-full flex flex-col">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-background/85 px-6 py-4 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/campaigns">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="min-w-0">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={locked}
              className="h-auto border-none bg-transparent p-0 text-lg font-semibold shadow-none focus-visible:ring-0"
              placeholder="Campaign name"
            />
            <div className="mt-1 flex items-center gap-2">
              <Badge
                variant="status"
                dotColor={
                  campaign.status === "sent"
                    ? "open"
                    : campaign.status === "sending"
                      ? "ai"
                      : campaign.status === "scheduled"
                        ? "snoozed"
                        : "neutral"
                }
              >
                {preparation ? "preparing" : campaign.status}
              </Badge>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowPreview(!showPreview)}>
            <Eye className="h-4 w-4 mr-2" />
            Preview
          </Button>
          {!isSent && (
            <Button variant="outline" onClick={handleSave} disabled={isSaving || locked}>
              <Save className="h-4 w-4 mr-2" />
              {isSaving ? "Saving..." : "Save"}
            </Button>
          )}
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
            <Button
              onClick={handleOpenSendDialog}
              disabled={preparation !== null && !preparation.stalled}
            >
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
              <Alert variant="destructive">
                <AlertDescription className="text-foreground">
                  {actionError ?? campaign.lastError}
                </AlertDescription>
              </Alert>
            )}

            <div className="text-sm text-muted-foreground">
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
                <label className="label-mono mb-2 block text-muted-foreground">Subject Line</label>
                <Input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter email subject"
                  className="text-lg"
                />
              </div>

              <div>
                <label className="label-mono mb-2 block text-muted-foreground">Preview Text</label>
                <Input
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  placeholder="Text shown in email preview (optional)"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  This text appears after the subject line in email clients
                </p>
              </div>

              <div>
                <label className="label-mono mb-2 block text-muted-foreground">
                  Footer Language
                </label>
                <Select
                  value={language}
                  onValueChange={(val) => setLanguage(val as EmailCampaignLanguage | "auto")}
                  disabled={locked}
                >
                  <SelectTrigger className="w-64" aria-label="Footer Language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">
                      Auto-detect ({EMAIL_LANGUAGE_LABELS[detectedLanguage]})
                    </SelectItem>
                    {EMAIL_CAMPAIGN_LANGUAGES.map((code) => (
                      <SelectItem key={code} value={code}>
                        {EMAIL_LANGUAGE_LABELS[code]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  Used for the unsubscribe footer and confirmation page.
                </p>
              </div>

              <div>
                <label className="label-mono mb-2 block text-muted-foreground">Email Content</label>
                <div className="overflow-hidden rounded-lg border border-border">
                  <div className="flex gap-2 border-b border-border bg-surface-2 px-3 py-2">
                    <button
                      type="button"
                      className="px-2 py-1 text-sm hover:bg-accent hover:text-foreground rounded-md"
                      onClick={() => setContent(content + "<h1>Heading</h1>")}
                    >
                      H1
                    </button>
                    <button
                      type="button"
                      className="px-2 py-1 text-sm hover:bg-accent hover:text-foreground rounded-md"
                      onClick={() => setContent(content + "<p>Paragraph</p>")}
                    >
                      P
                    </button>
                    <button
                      type="button"
                      className="px-2 py-1 text-sm hover:bg-accent hover:text-foreground rounded-md font-bold"
                      onClick={() => setContent(content + "<strong>Bold</strong>")}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      className="px-2 py-1 text-sm hover:bg-accent hover:text-foreground rounded-md"
                      onClick={() => setContent(content + '<a href="">Link</a>')}
                    >
                      Link
                    </button>
                    <button
                      type="button"
                      className="px-2 py-1 text-sm hover:bg-accent hover:text-foreground rounded-md"
                      onClick={() => setContent(content + "{{user.name|there}}")}
                    >
                      {"{{name}}"}
                    </button>
                  </div>
                  <Textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className="h-64 resize-none rounded-none border-0 bg-transparent p-4 font-mono text-sm focus-visible:ring-0 focus-visible:ring-offset-0"
                    placeholder="<p>Hello {{user.name|there}},</p>&#10;&#10;<p>Your email content here...</p>"
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Variables: <code className="font-mono">{"{{user.name}}"}</code>,{" "}
                  <code className="font-mono">{"{{user.email}}"}</code>,{" "}
                  <code className="font-mono">{"{{user.custom_attribute}}"}</code>. Add a fallback
                  when a value is missing with{" "}
                  <code className="font-mono">{"{{user.name|there}}"}</code>; without a fallback,
                  orphan spaces and commas are removed automatically.
                </p>
              </div>
            </fieldset>

            <div className="terminal-card rounded-2xl border border-border p-6">
              <h3 className="font-medium mb-2">Audience Targeting</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {isAudienceReadOnly
                  ? "Audience rule used when this campaign was sent."
                  : "Target specific users based on their properties, custom attributes, or behavior."}
              </p>
              <AudienceRuleBuilder
                value={audienceRules}
                onChange={setAudienceRules}
                eventNames={eventNames ?? []}
                workspaceId={activeWorkspace?._id}
                readOnly={isAudienceReadOnly || locked}
              />
            </div>

            {campaign.status !== "draft" && stats && (
              <div className="terminal-card rounded-2xl border border-border p-6">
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
                    <div
                      key={item.label}
                      className="rounded-lg border border-border bg-surface-2 p-4 text-center"
                    >
                      <div className="text-2xl font-bold">{item.value}</div>
                      <div className="text-sm text-muted-foreground">{item.label}</div>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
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
          <div className="w-1/2 overflow-auto border-l border-border bg-surface-2 p-6">
            <div className="mx-auto max-w-lg overflow-hidden rounded-2xl border border-border bg-background">
              <div className="bg-foreground text-background px-4 py-2 text-sm">
                <div className="font-medium">{subject || "No subject"}</div>
                <div className="text-muted-foreground text-xs">
                  {previewText || "Preview text..."}
                </div>
              </div>
              <div className="p-6">
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(content || "<p>Email content preview</p>"),
                  }}
                />
                <p className="mt-8 text-xs text-muted-foreground">
                  {footerCopy.receivedFrom.replace("{workspace}", activeWorkspace?.name ?? "")}{" "}
                  <span className="underline">{footerCopy.unsubscribe}</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <Dialog open={showSendDialog} onOpenChange={setShowSendDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {preparation?.stalled ? "Resume campaign preparation" : "Send campaign"}
            </DialogTitle>
            <DialogDescription>
              Review the recipients, sender, and e-mail credits before sending.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-sm">
            <div className="flex items-baseline justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-muted-foreground">Recipients</span>
              <span className="font-medium text-foreground" data-testid="send-confirm-recipients">
                {!sendPreview
                  ? "Calculating..."
                  : `${sendPreview.truncated ? "At least " : ""}${formatNumber(recipientCount)} ${
                      recipientCount === 1 ? "recipient" : "recipients"
                    }`}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-muted-foreground">Sender</span>
              <span className="font-medium text-foreground text-right" data-testid="send-confirm-sender">
                {sender ? (
                  <>
                    {sender.fromName} &lt;{sender.fromEmail}&gt;
                    {!sender.verified && (
                      <span className="ml-1 text-status-error">(unverified)</span>
                    )}
                  </>
                ) : (
                  <span className="text-status-error">No verified sender configured</span>
                )}
              </span>
            </div>

            <div className="rounded-xl border border-border bg-surface px-4 py-3">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-muted-foreground">E-mail credits</span>
                <span className="font-medium text-foreground" data-testid="send-confirm-credits">
                  {!sendPreview
                    ? "Calculating..."
                    : `${sendPreview.truncated ? "At least " : ""}${formatNumber(recipientCount)} ${
                        recipientCount === 1 ? "credit" : "credits"
                      } used`}
                </span>
              </div>
              {sendPreview && (
                <p
                  className={`mt-1 text-xs ${
                    exceedsCredits ? "text-status-error" : "text-muted-foreground"
                  }`}
                >
                  {exceedsCredits
                    ? `Exceeds your ${formatNumber(creditsRemaining)} remaining credits this period.`
                    : `${formatNumber(creditsAfterSend)} of ${formatNumber(creditsRemaining)} available credits remaining after send.`}
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowSendDialog(false)}
              disabled={isSending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmSend}
              disabled={isSending || !sendPreview}
            >
              <Send className="h-4 w-4 mr-2" />
              {isSending
                ? "Sending..."
                : preparation?.stalled
                  ? "Resume preparation"
                  : "Send Campaign"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
