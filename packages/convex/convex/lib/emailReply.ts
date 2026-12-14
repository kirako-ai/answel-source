// Replies sent by e-mail on e-mail conversations (#266). The inbox, the public API and the AI
// agent store a reply as a message; on a conversation whose channel is e-mail, that message also
// leaves as an e-mail in the visitor's thread, through the action `emailChannel:sendEmailViaProvider`
// (Resend, or SES from a verified domain, see replySender.ts). One path for all of them:
// `emailChannel:sendEmailReply` and the reply senders below both end in `queueEmailDelivery`.

import { makeFunctionReference, type FunctionReference } from "convex/server";
import MarkdownIt from "markdown-it";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { getEffectiveWorkspaceAccess } from "../billing/access";
import { loadSupportAttachmentDescriptorMap } from "../supportAttachments";
import { createError } from "../utils/errors";
import { getShallowRunAfter } from "../notifications/functionRefs";
import { escapeHtml } from "./emailDelivery";
import {
  INBOUND_EMAIL_DOMAIN,
  resolveReplySender,
  type ReplySender,
} from "./replySender";
import { getSesConfig } from "./ses";

export type SendEmailViaProviderArgs = {
  messageId: Id<"messages">;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  htmlBody: string;
  textBody?: string;
  fromName: string;
  fromEmail: string;
  provider?: "resend" | "ses";
  replyTo?: string;
  workspaceId?: Id<"workspaces">;
  emailMessageId: string;
  inReplyTo?: string;
  references?: string[];
  signature?: string;
};

const SEND_EMAIL_VIA_PROVIDER_REF = makeFunctionReference<
  "action",
  SendEmailViaProviderArgs,
  unknown
>("emailChannel:sendEmailViaProvider") as unknown as FunctionReference<
  "action",
  "internal",
  SendEmailViaProviderArgs,
  unknown
>;

// Helper to normalize email subject for thread matching
export function normalizeSubject(subject: string): string {
  return subject
    .replace(/^(re|fwd|fw):\s*/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// Helper to extract email address from "Name <email@example.com>" format
export function extractEmailAddress(emailString: string): string {
  const match = emailString.match(/<([^>]+)>/);
  return match ? match[1].toLowerCase() : emailString.toLowerCase().trim();
}

export async function findEmailThreadByMessageId(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  messageId: string
): Promise<Doc<"emailThreads"> | null> {
  const threads = await ctx.db
    .query("emailThreads")
    .withIndex("by_message_id", (q) => q.eq("messageId", messageId))
    .take(20);
  return threads.find((thread) => thread.workspaceId === workspaceId) ?? null;
}

// At most this many identifiers in the `References` header of a reply: the most recent ones
const MAX_REFERENCES = 20;

/** A Message-ID that can go into a header as is: `<...>`, no space, CR or LF inside. */
export function isHeaderMessageId(value: string): boolean {
  return /^<[^<>\s]+>$/.test(value);
}

// Generate a unique Message-ID for outbound emails
function generateMessageId(workspaceId: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 10);
  return `<${timestamp}.${random}.${workspaceId}@${INBOUND_EMAIL_DOMAIN}>`;
}

export type EmailSending = {
  emailConfig: Doc<"emailConfigs">;
  sender: ReplySender;
};

/**
 * How a workspace sends its e-mail replies. Throws when the e-mail channel is off, or when the
 * reply address is no longer allowed: the address was checked when saved, but its domain may have
 * been removed since (#173).
 */
export async function resolveEmailSending(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<EmailSending> {
  const emailConfig = await ctx.db
    .query("emailConfigs")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .first();
  if (!emailConfig || !emailConfig.enabled) {
    throw createError("CONFLICT", "Email channel not configured for this workspace");
  }
  const sender = await resolveReplySender(
    ctx,
    workspaceId,
    emailConfig.forwardingAddress,
    emailConfig.fromEmail
  );
  if (sender.provider === "ses" && !getSesConfig()) {
    throw createError(
      "CONFLICT",
      "Sending from a verified domain is not configured on this deployment (SES variables)."
    );
  }
  return { emailConfig, sender };
}

export type QueueEmailDeliveryInput = {
  conversation: Doc<"conversations">;
  // The message already stored: it takes the e-mail headers and its delivery status
  messageId: Id<"messages">;
  sending: EmailSending;
  authorName: string | undefined;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  htmlBody: string;
  textBody?: string;
  // Message-ID of the e-mail this one answers: threads the reply under it
  replyToMessageId?: string;
  attachments?: NonNullable<Doc<"messages">["emailMetadata"]>["attachments"];
};

/**
 * Gives a stored message its e-mail headers and thread record, and schedules the send. Returns
 * the Message-ID of the e-mail. The status of the message is "pending" until the action ends.
 */
export async function queueEmailDelivery(
  ctx: MutationCtx,
  input: QueueEmailDeliveryInput
): Promise<string> {
  const { conversation, sending } = input;
  const emailMessageId = generateMessageId(conversation.workspaceId);

  // Build references array for threading. The identifiers come from e-mails received: only
  // well-formed ones go into the headers, the last ones of the chain only.
  let references: string[] = [];
  let inReplyTo: string | undefined;
  if (input.replyToMessageId && isHeaderMessageId(input.replyToMessageId)) {
    inReplyTo = input.replyToMessageId;
    const existingThread = await findEmailThreadByMessageId(
      ctx,
      conversation.workspaceId,
      input.replyToMessageId
    );
    references = [...(existingThread?.references ?? []), input.replyToMessageId]
      .filter(isHeaderMessageId)
      .slice(-MAX_REFERENCES);
  }
  const threadReferences = references.length > 0 ? references : undefined;
  const now = Date.now();

  await ctx.db.patch(input.messageId, {
    channel: "email",
    emailMetadata: {
      subject: input.subject,
      from: sending.sender.fromEmail,
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      messageId: emailMessageId,
      inReplyTo,
      references: threadReferences,
      attachments: input.attachments,
    },
    deliveryStatus: "pending",
  });

  // Create email thread record
  await ctx.db.insert("emailThreads", {
    workspaceId: conversation.workspaceId,
    conversationId: conversation._id,
    messageId: emailMessageId,
    inReplyTo,
    references: threadReferences,
    subject: input.subject,
    normalizedSubject: normalizeSubject(input.subject),
    senderEmail: sending.sender.fromEmail,
    createdAt: now,
  });

  // Schedule email sending (will be handled by action)
  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, SEND_EMAIL_VIA_PROVIDER_REF, {
    messageId: input.messageId,
    to: input.to,
    cc: input.cc,
    bcc: input.bcc,
    subject: input.subject,
    htmlBody: input.htmlBody,
    textBody: input.textBody,
    fromName: sending.emailConfig.fromName || input.authorName || "Support",
    fromEmail: sending.sender.fromEmail,
    provider: sending.sender.provider,
    // From the client's own domain, the visitor's answer must still come back to the inbox
    replyTo: sending.sender.provider === "ses" ? sending.emailConfig.forwardingAddress : undefined,
    workspaceId: conversation.workspaceId,
    emailMessageId,
    inReplyTo,
    references: threadReferences,
    signature: sending.emailConfig.signature,
  });

  return emailMessageId;
}

/** Plain text as the HTML of an e-mail: paragraphs on blank lines, line breaks kept. */
export function plainTextToHtml(text: string): string {
  return escapeHtml(text.trim())
    .split(/\r?\n[ \t]*\r?\n/)
    .map((paragraph) => `<p>${paragraph.replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
}

// The AI agent writes Markdown. In an e-mail: no raw HTML from the text (escaped), no images
// (an AI answer must not load addresses taken from untrusted content), links kept.
const agentMarkdown = new MarkdownIt({ html: false, linkify: true, breaks: true }).disable("image");

/** Markdown of the AI agent as the HTML of an e-mail. */
export function markdownToEmailHtml(text: string): string {
  return agentMarkdown.render(text.trim()).trim();
}

/** Whether replies to this conversation leave as e-mails in the visitor's thread. */
export function isEmailConversation(conversation: Doc<"conversations">): boolean {
  return conversation.channel === "email";
}

const REPLY_PREFIX = /^re:\s*/i;

/**
 * The last e-mail the contact of the conversation sent into it: the reply goes to its sender
 * and threads under it. An e-mail from someone else (a person in copy who answered all) is not
 * one: the reply always goes to the contact, never to another person of the thread, and never to
 * an address only typed in the widget. Throws when the contact never wrote by e-mail here.
 */
export async function resolveConversationEmailTarget(
  ctx: QueryCtx,
  conversation: Doc<"conversations">
): Promise<Doc<"emailThreads">> {
  const visitor = conversation.visitorId ? await ctx.db.get(conversation.visitorId) : null;
  const contactEmail = visitor?.email ? extractEmailAddress(visitor.email) : null;
  if (visitor) {
    for await (const thread of ctx.db
      .query("emailThreads")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .order("desc")) {
      const messages = await ctx.db
        .query("messages")
        .withIndex("by_email_message_id", (q) => q.eq("emailMetadata.messageId", thread.messageId))
        .take(10);
      const message = messages.find((candidate) => candidate.conversationId === conversation._id);
      const fromContact = message
        ? message.senderType === "visitor" &&
          (message.senderId === visitor._id ||
            (contactEmail !== null &&
              extractEmailAddress(message.emailMetadata?.from ?? "") === contactEmail))
        : contactEmail !== null && thread.senderEmail === contactEmail;
      if (fromContact) {
        return thread;
      }
    }
  }
  throw createError(
    "CONFLICT",
    "The contact of this conversation has not written by e-mail: there is no address to reply to."
  );
}

export type ConversationEmailReply = {
  conversation: Doc<"conversations">;
  // The reply already stored as a message of the conversation
  message: Doc<"messages">;
  // The words that leave: the reply, or its translation into the visitor's language (#69)
  text: string;
  // "markdown" for the AI agent, whose answers are written in Markdown; plain text otherwise
  format?: "text" | "markdown";
  sending: EmailSending;
};

/**
 * Sends a reply of the team (or of the AI agent) as an e-mail in the thread of the contact's
 * last e-mail: to the address that wrote it, `In-Reply-To` and `References` set, "Re:" subject.
 * Attachments, which e-mail providers here do not carry, are added as links.
 */
export async function sendConversationEmailReply(
  ctx: MutationCtx,
  input: ConversationEmailReply
): Promise<string> {
  const { conversation, message } = input;
  const target = await resolveConversationEmailTarget(ctx, conversation);

  const baseSubject = (target.subject || conversation.subject || "").trim();
  const subject = baseSubject
    ? REPLY_PREFIX.test(baseSubject)
      ? baseSubject
      : `Re: ${baseSubject}`
    : "Re: Your message";

  const descriptors = message.attachmentIds?.length
    ? [...(await loadSupportAttachmentDescriptorMap(ctx, message.attachmentIds)).values()]
    : [];
  const links = descriptors.filter((descriptor) => descriptor.url);
  const author =
    message.senderType === "agent" ? await ctx.db.get(message.senderId as Id<"users">) : null;

  const textBody = [input.text.trim(), ...links.map((a) => `${a.fileName}: ${a.url}`)]
    .filter(Boolean)
    .join("\n\n");
  const bodyHtml = input.text.trim()
    ? input.format === "markdown"
      ? markdownToEmailHtml(input.text)
      : plainTextToHtml(input.text)
    : "";
  const htmlBody =
    bodyHtml +
    (links.length > 0
      ? `<p>${links
          .map((a) => `<a href="${escapeHtml(a.url!)}">${escapeHtml(a.fileName)}</a>`)
          .join("<br>")}</p>`
      : "");

  return await queueEmailDelivery(ctx, {
    conversation,
    messageId: message._id,
    sending: input.sending,
    authorName: author?.name?.trim() || undefined,
    to: [target.senderEmail],
    subject,
    htmlBody,
    textBody,
    replyToMessageId: target.messageId,
  });
}

/**
 * Sends a reply stored earlier or by another process: a held translation that is ready, or an
 * AI agent reply. A read-only workspace sends nothing (#112) and the message is marked failed; any
 * other failure marks it failed too instead of throwing, so that the translation or the AI action
 * never ends on an error.
 */
export async function sendEmailReplyOrMarkFailed(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  message: Doc<"messages">,
  text: string,
  format: "text" | "markdown" = "text"
): Promise<void> {
  const { access } = await getEffectiveWorkspaceAccess(ctx, conversation.workspaceId);
  if (access === "read_only") {
    // Not sent, and shown as such in the inbox rather than left without a trace
    await ctx.db.patch(message._id, { channel: "email", deliveryStatus: "failed" });
    return;
  }
  try {
    const sending = await resolveEmailSending(ctx, conversation.workspaceId);
    await sendConversationEmailReply(ctx, { conversation, message, text, format, sending });
  } catch (error) {
    console.error("Failed to queue the e-mail reply:", error);
    await ctx.db.patch(message._id, { channel: "email", deliveryStatus: "failed" });
  }
}
