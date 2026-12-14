import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import { getShallowRunAfter, routeEventRef } from "./notifications/functionRefs";
import { requireValidOrigin } from "./originValidation";
import { visitorQuickActionValidator } from "./schema/visitorAgentTables";
import { MAX_WEBSITE_SOURCES_PER_WORKSPACE } from "./lib/websiteCrawl";
import { createError, throwNotFound } from "./utils/errors";
import { resolveVisitorFromSession } from "./widgetSessions";
import {
  loadConversation,
  loadMessages,
  serializeContactSummary,
  serializeLead,
} from "./publicApi/serializers";
import { MAX_EVENT_DATA_BYTES } from "./webhooks/catalog";
import {
  emitContactIdentifiedIfNew,
  emitConversationStatusChanged,
  emitWebhookEvent,
  isIdentifiedContact,
  utf8Length,
} from "./webhooks/emit";

/**
 * Agent for visitors who are not customers yet (#18): settings, lead capture (#252) and the
 * booking link (#253). The answers themselves go through `aiAgentActions.generateResponse`.
 */

export const MAX_QUICK_ACTIONS = 4;
const MAX_LABEL_LENGTH = 60;
const MAX_QUICK_MESSAGE_LENGTH = 300;
const MAX_INSTRUCTIONS_LENGTH = 2000;
const MAX_NEED_LENGTH = 2000;
const MAX_NAME_LENGTH = 100;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LEAD_RESUBMIT_DELAY_MS = 30_000;

// Sender of the message that records a lead in the conversation. The widget shows it as a
// confirmation in the visitor's language.
export const LEAD_MESSAGE_SENDER_ID = "visitor-agent:lead";

export type VisitorQuickAction = {
  id: string;
  label: string;
  action: "message" | "contact" | "booking";
  message?: string;
};

export type VisitorAgentSettings = {
  enabled: boolean;
  instructions: string;
  quickActions: VisitorQuickAction[];
  leadCaptureEnabled: boolean;
  bookingUrl: string | null;
  privacyPolicyUrl: string | null;
};

const DEFAULT_SETTINGS: VisitorAgentSettings = {
  enabled: false,
  instructions: "",
  quickActions: [],
  leadCaptureEnabled: true,
  bookingUrl: null,
  privacyPolicyUrl: null,
};

async function getStoredSettings(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">
): Promise<Doc<"visitorAgentSettings"> | null> {
  return await ctx.db
    .query("visitorAgentSettings")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
    .unique();
}

export async function loadVisitorAgentSettings(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">
): Promise<VisitorAgentSettings> {
  const stored = await getStoredSettings(ctx, workspaceId);
  if (!stored) {
    return DEFAULT_SETTINGS;
  }
  return {
    enabled: stored.enabled,
    instructions: stored.instructions ?? "",
    quickActions: stored.quickActions,
    leadCaptureEnabled: stored.leadCaptureEnabled,
    bookingUrl: stored.bookingUrl ?? null,
    privacyPolicyUrl: stored.privacyPolicyUrl ?? null,
  };
}

/** An https address, or null when empty. Anything else is refused. */
export function normalizeHttpsUrl(value: string | null | undefined, field: string): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol === "https:" && !url.username && !url.password) {
      return url.toString();
    }
  } catch {
    // refused below
  }
  throw createError("INVALID_INPUT", `${field} must be an https address`);
}

function normalizeQuickActions(actions: VisitorQuickAction[]): VisitorQuickAction[] {
  if (actions.length > MAX_QUICK_ACTIONS) {
    throw createError("INVALID_INPUT", `Up to ${MAX_QUICK_ACTIONS} quick actions`);
  }
  return actions.map((action) => {
    const label = action.label.trim();
    if (!label || label.length > MAX_LABEL_LENGTH) {
      throw createError(
        "INVALID_INPUT",
        `A quick action needs a label of up to ${MAX_LABEL_LENGTH} characters`
      );
    }
    const message = action.message?.trim();
    if (message && message.length > MAX_QUICK_MESSAGE_LENGTH) {
      throw createError(
        "INVALID_INPUT",
        `A quick question is up to ${MAX_QUICK_MESSAGE_LENGTH} characters`
      );
    }
    return {
      id: action.id.trim().slice(0, 40) || label,
      label,
      action: action.action,
      ...(action.action === "message" && message ? { message } : {}),
    };
  });
}

export const getSettings = authQuery({
  args: { workspaceId: v.id("workspaces") },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<VisitorAgentSettings> => {
    return await loadVisitorAgentSettings(ctx, args.workspaceId);
  },
});

export const updateSettings = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    enabled: v.boolean(),
    instructions: v.string(),
    quickActions: v.array(visitorQuickActionValidator),
    leadCaptureEnabled: v.boolean(),
    bookingUrl: v.union(v.string(), v.null()),
    privacyPolicyUrl: v.union(v.string(), v.null()),
  },
  permission: "settings.workspace",
  handler: async (ctx, args): Promise<null> => {
    const instructions = args.instructions.trim();
    if (instructions.length > MAX_INSTRUCTIONS_LENGTH) {
      throw createError(
        "INVALID_INPUT",
        `Instructions are up to ${MAX_INSTRUCTIONS_LENGTH} characters`
      );
    }
    const quickActions = normalizeQuickActions(args.quickActions);
    const bookingUrl = normalizeHttpsUrl(args.bookingUrl, "The booking link");
    const privacyPolicyUrl = normalizeHttpsUrl(args.privacyPolicyUrl, "The privacy policy link");
    if (!bookingUrl && quickActions.some((action) => action.action === "booking")) {
      throw createError("INVALID_INPUT", "A booking quick action needs a booking link");
    }
    if (!args.leadCaptureEnabled && quickActions.some((action) => action.action === "contact")) {
      throw createError("INVALID_INPUT", "A contact quick action needs lead capture turned on");
    }
    const now = Date.now();
    const values = {
      enabled: args.enabled,
      instructions: instructions || undefined,
      quickActions,
      leadCaptureEnabled: args.leadCaptureEnabled,
      bookingUrl: bookingUrl ?? undefined,
      privacyPolicyUrl: privacyPolicyUrl ?? undefined,
      updatedAt: now,
    };
    const existing = await getStoredSettings(ctx, args.workspaceId);
    if (existing) {
      await ctx.db.patch(existing._id, values);
    } else {
      await ctx.db.insert("visitorAgentSettings", {
        workspaceId: args.workspaceId,
        ...values,
        createdAt: now,
      });
    }
    return null;
  },
});

export type PublicVisitorAgentSettings = {
  enabled: boolean;
  quickActions: VisitorQuickAction[];
  leadCaptureEnabled: boolean;
  bookingUrl: string | null;
  privacyPolicyUrl: string | null;
  // Named in the notice under the lead form (#252)
  companyName: string | null;
  // Hosts the agent's answers may link to: the website sources, booking and privacy pages
  linkHosts: string[];
};

function hostOf(url: string | null): string[] {
  if (!url) return [];
  try {
    return [new URL(url).hostname];
  } catch {
    return [];
  }
}

/** What the widget needs; the instructions stay on the server. */
export const getPublicSettings = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<PublicVisitorAgentSettings> => {
    const settings = await loadVisitorAgentSettings(ctx, args.workspaceId);
    if (!settings.enabled) {
      return {
        enabled: false,
        quickActions: [],
        leadCaptureEnabled: false,
        bookingUrl: null,
        privacyPolicyUrl: null,
        companyName: null,
        linkHosts: [],
      };
    }
    const workspace = await ctx.db.get(args.workspaceId);
    const sources = await ctx.db
      .query("websiteSources")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .take(MAX_WEBSITE_SOURCES_PER_WORKSPACE);
    const linkHosts = new Set([
      ...sources.flatMap((source) => hostOf(source.url)),
      ...hostOf(settings.bookingUrl),
      ...hostOf(settings.privacyPolicyUrl),
    ]);
    return {
      enabled: true,
      quickActions: settings.quickActions,
      leadCaptureEnabled: settings.leadCaptureEnabled,
      bookingUrl: settings.bookingUrl,
      privacyPolicyUrl: settings.privacyPolicyUrl,
      companyName: workspace?.name.trim() || null,
      linkHosts: [...linkHosts],
    };
  },
});

/** A visitor the customer's app did not identify as one of its users is a prospect. */
export function isProspect(visitor: Doc<"visitors"> | null): boolean {
  return Boolean(visitor) && !visitor?.externalUserId;
}

async function requireVisitorConversation(
  ctx: MutationCtx,
  args: {
    conversationId: Id<"conversations">;
    visitorId: Id<"visitors">;
    sessionToken?: string;
  }
): Promise<Doc<"conversations">> {
  const conversation = await ctx.db.get(args.conversationId);
  if (!conversation) {
    throwNotFound("Conversation");
  }
  const resolved = await resolveVisitorFromSession(ctx, {
    sessionToken: args.sessionToken,
    workspaceId: conversation.workspaceId,
  });
  if (resolved.visitorId !== args.visitorId || conversation.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized");
  }
  return conversation;
}

function formatLeadMessage(lead: { email: string; name?: string; need: string }): string {
  return [
    "Contact details left with the visitor agent.",
    `Email: ${lead.email}`,
    ...(lead.name ? [`Name: ${lead.name}`] : []),
    `Need: ${lead.need}`,
  ].join("\n");
}

// Messages read to build the transcript of `lead.captured`: older ones are left out
const TRANSCRIPT_READ_LIMIT = 200;

/**
 * The public messages of a conversation, for the transcript of `lead.captured` (#254): what the
 * visitor could see, so never an internal note (they live in their own table, not read here),
 * nor a team reply still waiting for its translation, nor the message that records the
 * lead itself. Oldest first. The most recent messages are kept, whole, as many as fit in
 * `budgetBytes` of JSON; `truncated` says that older ones were left out.
 */
async function loadLeadTranscript(
  ctx: MutationCtx,
  conversation: Doc<"conversations">,
  budgetBytes: number
): Promise<{ messages: Awaited<ReturnType<typeof loadMessages>>; truncated: boolean }> {
  const recent = await ctx.db
    .query("messages")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
    .order("desc")
    .take(TRANSCRIPT_READ_LIMIT + 1);
  let truncated = recent.length > TRANSCRIPT_READ_LIMIT;
  const visible = recent
    .slice(0, TRANSCRIPT_READ_LIMIT)
    .filter(
      (message) =>
        message.senderId !== LEAD_MESSAGE_SENDER_ID && message.translationStatus !== "pending"
    )
    .reverse();
  const serialized = await loadMessages(ctx, conversation, visible);

  const kept: typeof serialized = [];
  let used = 0;
  for (let index = serialized.length - 1; index >= 0; index -= 1) {
    // +1 for the comma between two messages
    const size = utf8Length(JSON.stringify(serialized[index])) + 1;
    if (used + size > budgetBytes) {
      truncated = true;
      break;
    }
    used += size;
    kept.unshift(serialized[index]);
  }
  return { messages: kept, truncated };
}

/** Data of the events of a lead: the lead, its contact and its conversation. */
async function loadLeadEventData(ctx: MutationCtx, lead: Doc<"visitorLeads">) {
  const [visitor, conversation] = await Promise.all([
    ctx.db.get(lead.visitorId),
    ctx.db.get(lead.conversationId),
  ]);
  if (!visitor || !conversation) {
    return null;
  }
  return {
    conversation,
    data: {
      object: serializeLead(lead),
      contact: serializeContactSummary(visitor),
      conversation: await loadConversation(ctx, conversation),
    },
  };
}

/**
 * `lead.captured`: the prospect and the transcript of the conversation (#254). The transcript
 * gets what is left of the 64 KB of an event once the rest is counted, so the event is never
 * reduced to ids: the prospect always arrives.
 */
async function emitLeadCaptured(ctx: MutationCtx, lead: Doc<"visitorLeads">): Promise<void> {
  const loaded = await loadLeadEventData(ctx, lead);
  if (!loaded) {
    return;
  }
  const withoutTranscript = {
    ...loaded.data,
    transcript: { messages: [], truncated: false },
  };
  // 2 KB kept for the keys of the transcript and the brackets
  const budget =
    MAX_EVENT_DATA_BYTES - utf8Length(JSON.stringify(withoutTranscript)) - 2048;
  const transcript = await loadLeadTranscript(ctx, loaded.conversation, Math.max(budget, 0));
  await emitWebhookEvent(ctx, {
    workspaceId: lead.workspaceId,
    type: "lead.captured",
    data: { ...loaded.data, transcript },
    contactId: lead.visitorId,
  });
}

/** `lead.booking_clicked`: the lead, as it is after the first click on the booking link. */
async function emitLeadBookingClicked(ctx: MutationCtx, lead: Doc<"visitorLeads">): Promise<void> {
  const loaded = await loadLeadEventData(ctx, lead);
  if (!loaded) {
    return;
  }
  await emitWebhookEvent(ctx, {
    workspaceId: lead.workspaceId,
    type: "lead.booking_clicked",
    data: loaded.data,
    contactId: lead.visitorId,
  });
}

/**
 * The prospect leaves their e-mail and need (#252). The lead is stored (one per conversation,
 * updated if sent again), recorded in the conversation for the team, and the team is notified.
 * `lead.captured` goes to the webhooks (#254) with the lead and the transcript: when the lead is
 * created, and again when a later submission changed something (same lead id, to upsert).
 */
export const submitLead = mutation({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.id("visitors"),
    sessionToken: v.optional(v.string()),
    origin: v.optional(v.string()),
    email: v.string(),
    name: v.optional(v.string()),
    need: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"visitorLeads">> => {
    const conversation = await requireVisitorConversation(ctx, args);
    const workspaceId = conversation.workspaceId;
    await requireValidOrigin(ctx, workspaceId, args.origin);
    // Only for prospects: an identified user of the customer's app talks to the support
    const visitor = await ctx.db.get(args.visitorId);
    if (!visitor || !isProspect(visitor)) {
      throw createError("PERMISSION_DENIED", "Lead capture is for visitors only");
    }

    const settings = await loadVisitorAgentSettings(ctx, workspaceId);
    if (!settings.enabled || !settings.leadCaptureEnabled) {
      throw createError("PERMISSION_DENIED", "Lead capture is turned off");
    }
    const email = args.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      throw createError("INVALID_INPUT", "Invalid email address");
    }
    const name = args.name?.trim().slice(0, MAX_NAME_LENGTH) || undefined;
    const need = args.need.trim().slice(0, MAX_NEED_LENGTH);
    if (!need) {
      throw createError("INVALID_INPUT", "Describe your need");
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("visitorLeads")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .unique();
    // The same form sent again right away (double click, retries) adds nothing
    if (existing && now - existing.updatedAt < LEAD_RESUBMIT_DELAY_MS) {
      return existing._id;
    }
    let leadId: Id<"visitorLeads">;
    let leadChanged = true;
    if (existing) {
      leadChanged = existing.email !== email || existing.name !== name || existing.need !== need;
      await ctx.db.patch(existing._id, { email, name, need, updatedAt: now });
      leadId = existing._id;
    } else {
      leadId = await ctx.db.insert("visitorLeads", {
        workspaceId,
        visitorId: args.visitorId,
        conversationId: conversation._id,
        email,
        name,
        need,
        createdAt: now,
        updatedAt: now,
      });
    }

    // The email stays on this visitor's profile, without merging it into another one: the lead
    // form does not prove who the visitor is
    if (!visitor.email) {
      const wasIdentified = isIdentifiedContact(visitor);
      await ctx.db.patch(visitor._id, { email });
      await emitContactIdentifiedIfNew(ctx, wasIdentified, visitor._id);
    }

    const content = formatLeadMessage({ email, name, need });
    const messageId = await ctx.db.insert("messages", {
      conversationId: conversation._id,
      workspaceId,
      senderId: LEAD_MESSAGE_SENDER_ID,
      senderType: "bot",
      content,
      createdAt: now,
    });
    await ctx.db.patch(conversation._id, {
      status: "open",
      updatedAt: now,
      lastMessageAt: now,
      unreadByAgent: (conversation.unreadByAgent || 0) + 1,
    });
    await emitConversationStatusChanged(ctx, conversation._id, conversation.status, "open");
    const lead = leadChanged ? await ctx.db.get(leadId) : null;
    if (lead) {
      await emitLeadCaptured(ctx, lead);
    }

    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, routeEventRef, {
      eventType: "chat_message",
      domain: "chat",
      audience: "agent",
      workspaceId,
      actorType: "visitor",
      actorVisitorId: args.visitorId,
      conversationId: conversation._id,
      title: "New lead",
      body: content,
      data: { conversationId: conversation._id, type: "visitor_lead" },
      eventKey: `visitor_lead:${messageId}`,
    });
    return leadId;
  },
});

/**
 * The visitor opened the booking link (#253): noted on the lead of the conversation when there
 * is one, and announced once by `lead.booking_clicked` (#254). The widget opens the link itself, right on the click, so no popup blocker stops it.
 */
export const recordBookingClick = mutation({
  args: {
    conversationId: v.id("conversations"),
    visitorId: v.id("visitors"),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<null> => {
    const conversation = await requireVisitorConversation(ctx, args);
    const lead = await ctx.db
      .query("visitorLeads")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
      .unique();
    if (lead) {
      const now = Date.now();
      await ctx.db.patch(lead._id, { bookingClickedAt: now, updatedAt: now });
      // Announced once: the later clicks only move the date on the lead
      if (lead.bookingClickedAt === undefined) {
        const clicked = await ctx.db.get(lead._id);
        if (clicked) {
          await emitLeadBookingClicked(ctx, clicked);
        }
      }
    }
    return null;
  },
});
