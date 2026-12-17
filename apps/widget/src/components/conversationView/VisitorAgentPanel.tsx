import { useState } from "react";
import { useT } from "../../i18n";
import { Button, Textarea, TextField } from "../ui";
import type { ConversationMessage } from "./types";

// Agent for visitors who are not customers yet (#18): quick actions, lead form, booking link.

export const LEAD_MESSAGE_SENDER_ID = "visitor-agent:lead";

export type VisitorQuickAction = {
  id: string;
  label: string;
  action: "message" | "contact" | "booking";
  message?: string;
};

export type PublicVisitorAgentSettings = {
  enabled: boolean;
  quickActions: VisitorQuickAction[];
  leadCaptureEnabled: boolean;
  bookingUrl: string | null;
  privacyPolicyUrl: string | null;
  companyName: string | null;
  linkHosts: string[];
};

export type LeadDetails = { email: string; name?: string; need: string };

const PREFILL_MESSAGES = 3;
const PREFILL_MESSAGE_LENGTH = 240;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function compact(text: string, maxLength: number): string {
  const compacted = text.replace(/\s+/g, " ").trim();
  return compacted.length <= maxLength
    ? compacted
    : `${compacted.slice(0, maxLength - 3).trim()}...`;
}

/** The need, prefilled from the visitor's last messages, as on kirako.ai. */
export function buildNeedPrefill(messages: ConversationMessage[] | undefined): string {
  return (messages ?? [])
    .filter((message) => message.senderType === "visitor" && message.content.trim())
    .slice(-PREFILL_MESSAGES)
    .map((message) => compact(message.content, PREFILL_MESSAGE_LENGTH))
    .join("\n");
}

/**
 * The booking address, with the prospect's e-mail and name when known: Calendly and Cal.com
 * both read `email` and `name` to prefill their form, other tools ignore them.
 */
export function buildBookingUrl(
  bookingUrl: string,
  prospect: { email?: string | null; name?: string | null }
): string | null {
  let url: URL;
  try {
    url = new URL(bookingUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") {
    return null;
  }
  if (prospect.email && !url.searchParams.has("email")) {
    url.searchParams.set("email", prospect.email);
  }
  if (prospect.name && !url.searchParams.has("name")) {
    url.searchParams.set("name", prospect.name);
  }
  return url.toString();
}

function isAiReply(message: ConversationMessage | undefined): boolean {
  return message?.senderType === "bot" && message.senderId === "ai-agent";
}

interface VisitorAgentPanelProps {
  settings: PublicVisitorAgentSettings;
  messages: ConversationMessage[] | undefined;
  isAiTyping: boolean;
  knownEmail?: string;
  onSendQuickMessage: (text: string) => void | Promise<void>;
  onSubmitLead: (lead: LeadDetails) => Promise<void>;
  onBookingOpened: () => void;
}

export function VisitorAgentPanel({
  settings,
  messages,
  isAiTyping,
  knownEmail,
  onSendQuickMessage,
  onSubmitLead,
  onBookingOpened,
}: VisitorAgentPanelProps) {
  const t = useT();
  const [formOpen, setFormOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [need, setNeed] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<LeadDetails | null>(null);

  const hasVisitorMessage = (messages ?? []).some((message) => message.senderType === "visitor");
  const hasLead =
    submitted !== null ||
    (messages ?? []).some((message) => message.senderId === LEAD_MESSAGE_SENDER_ID);
  const canCapture = settings.leadCaptureEnabled && !hasLead;
  const lastMessage = messages?.[messages.length - 1];

  const openForm = () => {
    setEmail((current) => current || knownEmail || "");
    setNeed(buildNeedPrefill(messages));
    setError(null);
    setFormOpen(true);
  };

  const openBooking = () => {
    if (!settings.bookingUrl) return;
    const url = buildBookingUrl(settings.bookingUrl, {
      email: submitted?.email ?? knownEmail,
      name: submitted?.name,
    });
    if (!url) return;
    // Opened on the click itself, so that no popup blocker stops it
    window.open(url, "_blank", "noopener,noreferrer");
    onBookingOpened();
  };

  const runQuickAction = (action: VisitorQuickAction) => {
    if (action.action === "contact") {
      openForm();
    } else if (action.action === "booking") {
      openBooking();
    } else {
      void onSendQuickMessage(action.message?.trim() || action.label);
    }
  };

  const submit = async () => {
    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError(t("visitorAgent.form.invalidEmail"));
      return;
    }
    if (!need.trim()) {
      setError(t("visitorAgent.form.needRequired"));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    const lead = { email: trimmedEmail, name: name.trim() || undefined, need: need.trim() };
    try {
      await onSubmitLead(lead);
      setSubmitted(lead);
      setFormOpen(false);
    } catch {
      setError(t("visitorAgent.form.failed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (formOpen) {
    return (
      <form
        className="answel-lead-form"
        data-testid="widget-lead-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="answel-lead-form-title">{t("visitorAgent.form.title")}</p>
        <label className="answel-lead-field">
          <span>{t("visitorAgent.form.email")}</span>
          <TextField
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            className="answel-email-input"
          />
        </label>
        <label className="answel-lead-field">
          <span>{t("visitorAgent.form.name")}</span>
          <TextField
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            maxLength={100}
            className="answel-email-input"
          />
        </label>
        <label className="answel-lead-field">
          <span>{t("visitorAgent.form.need")}</span>
          <Textarea
            value={need}
            onChange={(event) => setNeed(event.target.value)}
            maxLength={2000}
            rows={3}
            maxRows={6}
          />
        </label>
        <p className="answel-lead-notice">
          {settings.companyName
            ? t("visitorAgent.form.notice", { company: settings.companyName })
            : t("visitorAgent.form.noticeNoCompany")}
          {settings.privacyPolicyUrl && (
            <>
              {" "}
              <a href={settings.privacyPolicyUrl} target="_blank" rel="noopener noreferrer">
                {t("visitorAgent.form.privacy")}
              </a>
            </>
          )}
        </p>
        {error && (
          <p className="answel-ticket-error" role="alert" aria-live="polite">
            {error}
          </p>
        )}
        <div className="answel-lead-actions">
          <Button type="submit" size="sm" className="answel-email-submit" disabled={isSubmitting}>
            {t("visitorAgent.form.submit")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="answel-email-skip"
            onClick={() => setFormOpen(false)}
            disabled={isSubmitting}
          >
            {t("visitorAgent.form.cancel")}
          </Button>
        </div>
      </form>
    );
  }

  const quickActions = settings.quickActions.filter(
    (action) =>
      (action.action !== "contact" || canCapture) &&
      (action.action !== "booking" || settings.bookingUrl)
  );
  if (!hasVisitorMessage && quickActions.length > 0) {
    return (
      <div className="answel-common-issues" data-testid="widget-visitor-quick-actions">
        <div className="answel-common-issues-grid">
          {quickActions.map((action) => (
            <Button
              key={action.id}
              variant="outline"
              size="sm"
              className="answel-common-issue-btn"
              onClick={() => runQuickAction(action)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      </div>
    );
  }

  const showNextSteps =
    !isAiTyping && isAiReply(lastMessage) && (canCapture || Boolean(settings.bookingUrl));
  if (!showNextSteps) {
    return null;
  }
  return (
    <div className="answel-visitor-next-steps" data-testid="widget-visitor-next-steps">
      {canCapture && (
        <Button variant="outline" size="sm" className="answel-common-issue-btn" onClick={openForm}>
          {t("visitorAgent.leaveDetails")}
        </Button>
      )}
      {settings.bookingUrl && (
        <Button
          variant="outline"
          size="sm"
          className="answel-common-issue-btn"
          onClick={openBooking}
        >
          {t("visitorAgent.bookMeeting")}
        </Button>
      )}
    </div>
  );
}
