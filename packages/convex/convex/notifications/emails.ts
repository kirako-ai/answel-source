// Notification e-mails (#391): new visitor messages and mentions for members (direction A), and
// the reply notification for visitors (neutral template in the customer's name and colors).

import {
  renderMemberEmail,
  renderVisitorEmail,
  type Inline,
  type RenderedEmail,
  type RichText,
  type ThreadMessage,
  type VisitorBrand,
} from "../lib/emailLayout";

function settingsFooter(text: string, settingsUrl: string | null): RichText {
  return settingsUrl
    ? ([`${text} `, { link: "Notification settings", href: settingsUrl }] as Inline[])
    : text;
}

/** Shown without scheme or trailing slash: "acme.com/pricing". */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function hostOf(url: string): string {
  return new URL(url).host;
}

export function buildNewVisitorMessageEmail(args: {
  workspaceName: string;
  senderName: string;
  senderEmail: string | null;
  channel: string;
  pageUrl: string | null;
  newCount: number;
  thread: ThreadMessage[];
  inboxUrl: string | null;
  settingsUrl: string | null;
}): RenderedEmail {
  const subject =
    args.newCount > 1
      ? `${args.newCount} new messages from ${args.senderName}`
      : `New message from ${args.senderName}`;
  const latest = [...args.thread].reverse().find((message) => !message.fromTeam);
  return renderMemberEmail({
    subject,
    preheader: latest ? latest.text.slice(0, 140) : subject,
    label: `${args.workspaceName} · Inbox`,
    title: `${args.senderName} wrote to ${args.workspaceName}`,
    blocks: [
      {
        type: "status",
        parts: [
          args.newCount > 1 ? `${args.newCount} new messages` : "New message",
          args.channel,
          ...(args.pageUrl ? [displayUrl(args.pageUrl)] : []),
        ],
      },
      { type: "messages", items: args.thread },
      ...(args.inboxUrl
        ? [{ type: "button" as const, label: "Reply in answel", url: args.inboxUrl }]
        : []),
    ],
    footer: [settingsFooter(`New message alerts for ${args.workspaceName}.`, args.settingsUrl)],
  });
}

export function buildMentionEmail(args: {
  workspaceName: string;
  authorName: string;
  where: "conversation" | "ticket";
  note: string;
  link: string | null;
  settingsUrl: string | null;
}): RenderedEmail {
  return renderMemberEmail({
    subject: `${args.authorName} mentioned you`,
    preheader: args.note.slice(0, 140),
    label: `${args.workspaceName} · Mention`,
    title: `${args.authorName} mentioned you`,
    blocks: [
      {
        type: "paragraph",
        content: [
          { strong: args.authorName },
          ` mentioned you in an internal note on a ${args.where}.`,
        ],
      },
      { type: "quote", meta: "Internal note", text: args.note },
      ...(args.link
        ? [
            {
              type: "button" as const,
              label: args.where === "conversation" ? "Open the conversation" : "Open the ticket",
              url: args.link,
            },
          ]
        : []),
    ],
    footer: [settingsFooter(`Mention alerts for ${args.workspaceName}.`, args.settingsUrl)],
  });
}

export function buildAssignmentEmail(args: {
  workspaceName: string;
  where: "conversation" | "ticket";
  assignerName: string | null;
  contactName: string;
  preview: string | null;
  link: string | null;
  settingsUrl: string | null;
}): RenderedEmail {
  const isConversation = args.where === "conversation";
  const subject = isConversation
    ? args.assignerName
      ? `${args.assignerName} assigned a conversation to you`
      : "Conversation assigned to you"
    : args.preview
      ? `Ticket assigned: ${args.preview}`
      : args.assignerName
        ? `${args.assignerName} assigned a ticket to you`
        : "Ticket assigned to you";
  const title = isConversation ? "Conversation assigned to you" : "Ticket assigned to you";
  const relation = isConversation ? "a conversation with" : "a ticket from";
  const intro: Inline[] = args.assignerName
    ? [
        { strong: args.assignerName },
        ` assigned you ${relation} `,
        { strong: args.contactName },
        ".",
      ]
    : [`You've been assigned ${relation} `, { strong: args.contactName }, "."];
  const preheader = args.preview
    ? args.preview.slice(0, 140)
    : args.assignerName
      ? `${args.assignerName} assigned you ${relation} ${args.contactName}.`
      : `You've been assigned ${relation} ${args.contactName}.`;

  return renderMemberEmail({
    subject,
    preheader,
    label: `${args.workspaceName} · Assignment`,
    title,
    blocks: [
      { type: "paragraph", content: intro },
      ...(args.preview
        ? [
            {
              type: "quote" as const,
              meta: isConversation ? "Latest message" : "Ticket",
              text: args.preview,
            },
          ]
        : []),
      ...(args.link
        ? [
            {
              type: "button" as const,
              label: isConversation ? "Open the conversation" : "Open the ticket",
              url: args.link,
            },
          ]
        : []),
    ],
    footer: [settingsFooter(`Assignment alerts for ${args.workspaceName}.`, args.settingsUrl)],
  });
}

/**
 * The visitor's notification of new replies in a chat conversation. Sent on behalf of the
 * customer: its name, its colors, no mention of answel (decision of 2026-12-15).
 */
export function buildSupportReplyEmail(args: {
  brand: VisitorBrand;
  newCount: number;
  thread: ThreadMessage[];
  websiteUrl: string | null;
}): RenderedEmail {
  const name = args.brand.name;
  const subject =
    args.newCount > 1 ? `${args.newCount} new messages from ${name}` : `New message from ${name}`;
  const latest = [...args.thread].reverse().find((message) => message.fromTeam);
  return renderVisitorEmail({
    subject,
    preheader: latest ? latest.text.slice(0, 140) : subject,
    brand: args.brand,
    blocks: [
      {
        type: "paragraph",
        content:
          args.newCount > 1
            ? `You have ${args.newCount} new replies in your conversation with ${name}.`
            : `You have a new reply in your conversation with ${name}.`,
      },
      { type: "messages", items: args.thread },
      ...(args.websiteUrl
        ? [{ type: "button" as const, label: "Continue the conversation", url: args.websiteUrl }]
        : []),
    ],
    footer: [
      args.websiteUrl
        ? ([
            `You get this e-mail because you started a conversation with ${name} on `,
            { link: hostOf(args.websiteUrl), href: new URL(args.websiteUrl).origin },
            ".",
          ] as Inline[])
        : `You get this e-mail because you started a conversation with ${name}.`,
    ],
  });
}
