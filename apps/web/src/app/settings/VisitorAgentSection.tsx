"use client";

import { useEffect, useState } from "react";
import { Button, Card, Input } from "@answel/ui";
import { Globe, RefreshCw, Trash2, UserPlus } from "lucide-react";
import type { Id } from "@answel/convex/dataModel";
import { getErrorMessage } from "@answel/web-shared";
import {
  useVisitorAgentConvex,
  type VisitorQuickAction,
  type VisitorQuickActionKind,
  type WebsiteSource,
} from "./hooks/useVisitorAgentConvex";

// Agent for visitors who are not customers yet (#18)

const MAX_QUICK_ACTIONS = 4;

const ACTION_LABELS: Record<VisitorQuickActionKind, string> = {
  message: "Ask a question",
  contact: "Open the contact form",
  booking: "Open the booking link",
};

function describeSource(source: WebsiteSource): string {
  if (source.status === "pending" || source.status === "crawling") {
    return "Reading the pages...";
  }
  const pages = `${source.pageCount} page${source.pageCount === 1 ? "" : "s"}`;
  const date = source.lastCrawledAt
    ? `, read on ${new Date(source.lastCrawledAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
    : "";
  return `${pages}${date}`;
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
        checked ? "bg-primary" : "bg-gray-300"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-background transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function WebsiteSources({ workspaceId }: { workspaceId: Id<"workspaces"> }): React.JSX.Element {
  const { sources, addSource, recrawlSource, removeSource } = useVisitorAgentConvex(workspaceId);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const add = async () => {
    setIsAdding(true);
    setError(null);
    try {
      await addSource({ workspaceId, url });
      setUrl("");
    } catch (caught) {
      setError(getErrorMessage(caught, "Could not add this address."));
    } finally {
      setIsAdding(false);
    }
  };

  const runOnSource = async (
    action: typeof recrawlSource,
    sourceId: Id<"websiteSources">,
    fallback: string
  ) => {
    setError(null);
    try {
      await action({ workspaceId, sourceId });
    } catch (caught) {
      setError(getErrorMessage(caught, fallback));
    }
  };

  return (
    <div className="space-y-2" data-testid="visitor-agent-sources">
      <label className="text-sm font-medium" htmlFor="visitor-agent-source-url">
        Website and documentation
      </label>
      <p className="text-xs text-muted-foreground">
        The agent reads these pages, besides your public help center articles. Pages are read again
        every week, or by hand at most once an hour, within the site&apos;s robots.txt. Up to 5
        addresses and 500 pages.
      </p>
      {(sources ?? []).map((source) => (
        <div
          key={source._id}
          className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
        >
          <div className="min-w-0">
            <p className="truncate text-sm">{source.url}</p>
            <p className="text-xs text-muted-foreground">
              {describeSource(source)}
              {source.lastError ? ` (${source.lastError})` : ""}
            </p>
          </div>
          <div className="flex shrink-0 gap-1">
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Read ${source.url} again`}
              disabled={source.status === "crawling" || source.status === "pending"}
              onClick={() =>
                void runOnSource(recrawlSource, source._id, "Could not read this address again.")
              }
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Remove ${source.url}`}
              onClick={() =>
                void runOnSource(removeSource, source._id, "Could not remove this address.")
              }
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <Input
          id="visitor-agent-source-url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://example.com or https://docs.example.com"
        />
        <Button onClick={() => void add()} disabled={!url.trim() || isAdding}>
          <Globe className="mr-1 h-4 w-4" />
          Add
        </Button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

export function VisitorAgentSection({
  workspaceId,
}: {
  workspaceId?: Id<"workspaces">;
}): React.JSX.Element | null {
  const { settings, saveSettings } = useVisitorAgentConvex(workspaceId);
  const [enabled, setEnabled] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [quickActions, setQuickActions] = useState<VisitorQuickAction[]>([]);
  const [leadCaptureEnabled, setLeadCaptureEnabled] = useState(true);
  const [bookingUrl, setBookingUrl] = useState("");
  const [privacyPolicyUrl, setPrivacyPolicyUrl] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!settings) return;
    setEnabled(settings.enabled);
    setInstructions(settings.instructions);
    setQuickActions(settings.quickActions);
    setLeadCaptureEnabled(settings.leadCaptureEnabled);
    setBookingUrl(settings.bookingUrl ?? "");
    setPrivacyPolicyUrl(settings.privacyPolicyUrl ?? "");
  }, [settings]);

  if (!workspaceId) return null;

  const updateAction = (index: number, patch: Partial<VisitorQuickAction>) => {
    setQuickActions((current) =>
      current.map((action, i) => (i === index ? { ...action, ...patch } : action))
    );
  };

  const save = async () => {
    setIsSaving(true);
    setMessage(null);
    try {
      await saveSettings({
        workspaceId,
        enabled,
        instructions,
        quickActions: quickActions.map((action) => ({
          id: action.id,
          label: action.label,
          action: action.action,
          ...(action.action === "message" && action.message ? { message: action.message } : {}),
        })),
        leadCaptureEnabled,
        bookingUrl: bookingUrl.trim() || null,
        privacyPolicyUrl: privacyPolicyUrl.trim() || null,
      });
      setMessage({ tone: "ok", text: "Visitor agent saved." });
    } catch (caught) {
      setMessage({ tone: "error", text: getErrorMessage(caught, "Could not save. Try again.") });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="mt-4 p-6" data-testid="visitor-agent-section">
      <div className="mb-2 flex items-center gap-2">
        <UserPlus className="h-5 w-5" />
        <h2 className="text-base font-medium">Visitor agent</h2>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        Answers pre-sales questions from visitors who are not customers yet (not identified by your
        app), from your help center and your website. It offers quick actions, collects leads and
        shares your booking link. Each reply counts in your AI replies.
      </p>

      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
          <div>
            <p className="font-medium">Enable the visitor agent</p>
            <p className="text-sm text-muted-foreground">
              Works even when the AI Agent for customers is off
            </p>
          </div>
          <Toggle checked={enabled} onChange={setEnabled} label="Enable the visitor agent" />
        </div>

        <WebsiteSources workspaceId={workspaceId} />

        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="visitor-agent-instructions">
            Pre-sales instructions (optional)
          </label>
          <textarea
            id="visitor-agent-instructions"
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            maxLength={2000}
            placeholder="e.g., We sell to teams of 1 to 5. Suggest the yearly plan. Offer a demo for larger teams."
            className="min-h-[70px] w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-2" data-testid="visitor-agent-quick-actions">
          <p className="text-sm font-medium">Quick actions</p>
          <p className="text-xs text-muted-foreground">
            Buttons shown when a visitor starts a conversation. Up to {MAX_QUICK_ACTIONS}.
          </p>
          {quickActions.map((action, index) => (
            <div key={action.id} className="space-y-2 rounded-md border p-3">
              <div className="flex gap-2">
                <Input
                  aria-label={`Quick action ${index + 1} label`}
                  value={action.label}
                  maxLength={60}
                  onChange={(event) => updateAction(index, { label: event.target.value })}
                  placeholder="Button label"
                />
                <select
                  aria-label={`Quick action ${index + 1} type`}
                  value={action.action}
                  onChange={(event) =>
                    updateAction(index, { action: event.target.value as VisitorQuickActionKind })
                  }
                  className="rounded-md border bg-background px-2 text-sm"
                >
                  {(Object.keys(ACTION_LABELS) as VisitorQuickActionKind[]).map((kind) => (
                    <option key={kind} value={kind}>
                      {ACTION_LABELS[kind]}
                    </option>
                  ))}
                </select>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove quick action ${index + 1}`}
                  onClick={() =>
                    setQuickActions((current) => current.filter((_, i) => i !== index))
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {action.action === "message" && (
                <Input
                  aria-label={`Quick action ${index + 1} question`}
                  value={action.message ?? ""}
                  maxLength={300}
                  onChange={(event) => updateAction(index, { message: event.target.value })}
                  placeholder="Question sent to the agent (the label if empty)"
                />
              )}
            </div>
          ))}
          {quickActions.length < MAX_QUICK_ACTIONS && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setQuickActions((current) => [
                  ...current,
                  { id: `action-${Date.now()}`, label: "", action: "message" },
                ])
              }
            >
              Add a quick action
            </Button>
          )}
        </div>

        <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3">
          <div>
            <p className="font-medium">Lead capture</p>
            <p className="text-sm text-muted-foreground">
              Visitors can leave their email and need, prefilled from the conversation
            </p>
          </div>
          <Toggle
            checked={leadCaptureEnabled}
            onChange={setLeadCaptureEnabled}
            label="Lead capture"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="visitor-agent-privacy-url">
            Privacy policy link (optional)
          </label>
          <Input
            id="visitor-agent-privacy-url"
            value={privacyPolicyUrl}
            onChange={(event) => setPrivacyPolicyUrl(event.target.value)}
            placeholder="https://example.com/privacy"
          />
          <p className="text-xs text-muted-foreground">Linked under the contact form.</p>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="visitor-agent-booking-url">
            Booking link (optional)
          </label>
          <Input
            id="visitor-agent-booking-url"
            value={bookingUrl}
            onChange={(event) => setBookingUrl(event.target.value)}
            placeholder="https://cal.com/you/demo or https://calendly.com/you/demo"
          />
          <p className="text-xs text-muted-foreground">
            Your scheduling page. The visitor&apos;s email and name are added when known, for
            Calendly and Cal.com to prefill.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button onClick={() => void save()} disabled={isSaving}>
            {isSaving ? "Saving..." : "Save visitor agent"}
          </Button>
          {message && (
            <p className={`text-sm ${message.tone === "ok" ? "text-green-700" : "text-red-600"}`}>
              {message.text}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
