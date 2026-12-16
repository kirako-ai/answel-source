import type { Doc, Id } from "../_generated/dataModel";
import { formatEmailDateTime, type ThreadMessage } from "../lib/emailLayout";
import {
  DEFAULT_ADMIN_WEB_APP_BASE_URL,
  EMAIL_DEBOUNCE_MS,
  MAX_BATCH_MESSAGES,
  NotifyNewMessageMode,
} from "./contracts";

export function truncatePreview(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}...`;
}

export function buildDefaultEventKey(args: {
  eventType: string;
  conversationId?: Id<"conversations">;
  ticketId?: Id<"tickets">;
  outboundMessageId?: Id<"outboundMessages">;
  campaignId?: Id<"pushCampaigns">;
  actorUserId?: Id<"users">;
  actorVisitorId?: Id<"visitors">;
}): string {
  const primaryId =
    args.conversationId ?? args.ticketId ?? args.outboundMessageId ?? args.campaignId ?? "none";
  const actorId = args.actorUserId ?? args.actorVisitorId ?? "system";
  return `${args.eventType}:${String(primaryId)}:${String(actorId)}:${Date.now()}`;
}

export function normalizeHttpUrl(value: string | null | undefined): string | null {
  const rawValue = value?.trim();
  if (!rawValue) {
    return null;
  }

  try {
    const url = new URL(rawValue);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function getAdminWebAppBaseUrl(): string {
  return (
    process.env.ANSWEL_WEB_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_ANSWEL_WEB_APP_URL?.trim() ||
    DEFAULT_ADMIN_WEB_APP_BASE_URL
  );
}

export function buildAdminConversationInboxUrl(conversationId: Id<"conversations">): string | null {
  const normalizedBaseUrl = normalizeHttpUrl(getAdminWebAppBaseUrl());
  if (!normalizedBaseUrl) {
    return null;
  }

  try {
    const url = new URL(normalizedBaseUrl);
    url.pathname = "/inbox";
    url.search = "";
    url.searchParams.set("conversationId", conversationId);
    return url.toString();
  } catch {
    return null;
  }
}

/** The ticket page in the admin app (#187). */
export function buildAdminTicketUrl(ticketId: Id<"tickets">): string | null {
  const normalizedBaseUrl = normalizeHttpUrl(getAdminWebAppBaseUrl());
  if (!normalizedBaseUrl) {
    return null;
  }

  try {
    const url = new URL(normalizedBaseUrl);
    url.pathname = `/tickets/${ticketId}`;
    url.search = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function truncateText(value: string, maxLength: number): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value;
}

export function getSupportSenderLabel(
  message: Doc<"messages">,
  supportSenderLabels: Map<string, string>
): string {
  if (message.senderType === "bot") {
    return "Support bot";
  }
  if (message.senderType === "agent" || message.senderType === "user") {
    return supportSenderLabels.get(message.senderId) ?? "Support";
  }
  return "Support";
}

/** The recent thread of a conversation, as the e-mail layout shows it (#391). */
export function buildEmailThread(args: {
  messages: Doc<"messages">[];
  newMessageIds: Set<Id<"messages">>;
  visitorLabel: string;
  visitorDetail?: string | null;
  supportSenderLabels: Map<string, string>;
}): ThreadMessage[] {
  return args.messages.map((message) => {
    const fromTeam = message.senderType !== "visitor";
    return {
      author: fromTeam ? getSupportSenderLabel(message, args.supportSenderLabels) : args.visitorLabel,
      ...(!fromTeam && args.visitorDetail ? { detail: args.visitorDetail } : {}),
      time: formatEmailDateTime(message.createdAt),
      text: truncateText(message.content, 600),
      fromTeam,
      isNew: args.newMessageIds.has(message._id),
    };
  });
}

/** A page of the admin app, such as `/settings?section=notifications`. */
export function buildAdminAppUrl(pathAndQuery: string): string | null {
  const normalizedBaseUrl = normalizeHttpUrl(getAdminWebAppBaseUrl());
  if (!normalizedBaseUrl) {
    return null;
  }
  try {
    return new URL(pathAndQuery, normalizedBaseUrl).toString();
  } catch {
    return null;
  }
}

export function isSupportSenderType(senderType: string): boolean {
  return senderType === "agent" || senderType === "bot";
}

export function isRelevantMessageForMode(message: Doc<"messages">, mode: NotifyNewMessageMode): boolean {
  if (mode === "send_member_email") {
    return message.senderType === "visitor";
  }

  return isSupportSenderType(message.senderType);
}

export function buildDebouncedEmailBatch(args: {
  recentMessagesDesc: Doc<"messages">[];
  mode: NotifyNewMessageMode;
  triggerMessageId: Id<"messages"> | undefined;
  triggerSentAt: number;
}): Doc<"messages">[] {
  const latestRelevant = args.recentMessagesDesc.find((message) =>
    isRelevantMessageForMode(message, args.mode)
  );

  if (!latestRelevant) {
    return [];
  }

  if (args.triggerMessageId) {
    if (latestRelevant._id !== args.triggerMessageId) {
      return [];
    }
  } else if (latestRelevant.createdAt > args.triggerSentAt) {
    return [];
  }

  const batchDesc: Doc<"messages">[] = [];
  let collecting = false;

  for (const message of args.recentMessagesDesc) {
    if (!collecting) {
      if (message._id !== latestRelevant._id) {
        continue;
      }
      collecting = true;
    }

    if (!isRelevantMessageForMode(message, args.mode)) {
      break;
    }

    if (batchDesc.length > 0) {
      const previousMessage = batchDesc[batchDesc.length - 1];
      if (previousMessage.createdAt - message.createdAt > EMAIL_DEBOUNCE_MS) {
        break;
      }
    }

    batchDesc.push(message);

    if (batchDesc.length >= MAX_BATCH_MESSAGES) {
      break;
    }
  }

  return batchDesc.reverse();
}

export function buildVisitorWebsiteUrl(visitor: Doc<"visitors"> | null): string | null {
  return normalizeHttpUrl(visitor?.currentUrl);
}
