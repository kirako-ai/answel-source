import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { dayKey } from "../articleStats";
import { currentWindow, usageAnchor } from "../billing/aiUsage";
import { HOSTED_ONBOARDING_WIDGET_STEP } from "../workspaceHostedOnboardingShared";
import { formatReadableVisitorId } from "../visitorReadableId";
import { createError } from "../utils/errors";
import {
  DEMO_ARTICLES,
  DEMO_COLLECTIONS,
  DEMO_SEGMENTS,
  DEMO_SNIPPETS,
  DEMO_TAGS,
  DEMO_TICKET_FORM,
  DEMO_TRANSLATIONS,
  DEMO_VISITOR_SESSION_PREFIX,
  DEMO_WORKSPACE_NAME,
} from "./appleDemoCatalog";
import {
  DEMO_CONTACTS,
  DEMO_CONTACT_EVENTS,
  DEMO_CONVERSATIONS,
  DEMO_TICKETS,
  type DemoContact,
} from "./appleDemoContacts";
import {
  DEMO_CAMPAIGNS,
  DEMO_CHECKLIST,
  DEMO_NPS_COMMENTS,
  DEMO_OUTBOUND,
  LEGACY_OUTBOUND_NAMES,
  DEMO_SEARCHES,
  DEMO_SERIES,
  DEMO_SURVEY_NAME,
  DEMO_TOOLTIP,
  DEMO_TOURS,
} from "./appleDemoEngagement";

/**
 * Product demo workspace (#417): the fictional support desk of "Apple Support".
 *
 * Re-runnable seed that writes only into the workspace passed as argument, and only when the
 * caller also passes the e-mail address of that workspace's owner (a typo in the id cannot
 * seed another workspace). It never touches members, billing, Stripe, sending domains or
 * settings other than the messenger, the AI agent and automation settings. It inserts rows
 * directly, so no e-mail, push notification, webhook, AI call or scheduled job is triggered.
 * Run it with scripts/demo-workspace-seed.sh.
 */

/** Branding of the demo desk: light, near white, blue accent (set in the messenger settings). */
const DEMO_BRAND = { accent: "#0071E3", background: "#F5F5F7" } as const;

/** Generic support avatar: initials on a grey circle. */
const AVATAR_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">' +
  '<circle cx="128" cy="128" r="128" fill="#E8E8ED"/>' +
  '<text x="128" y="128" text-anchor="middle" dominant-baseline="central" ' +
  'font-family="-apple-system, \'SF Pro Text\', \'Helvetica Neue\', Helvetica, Arial, sans-serif" ' +
  'font-size="104" font-weight="600" fill="#6E6E73">AS</text></svg>';

const SETUP_KEY_NAME = "Support desk integration";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;
const CLEANUP_BATCH = 12;

const targetArgs = {
  workspaceId: v.id("workspaces"),
  confirmOwnerEmail: v.string(),
};

type Target = {
  workspace: Doc<"workspaces">;
  owner: Id<"users">;
  /** Owner first, then the other members who can answer conversations */
  agents: Array<{ id: Id<"users">; name: string }>;
};

async function loadTarget(
  ctx: QueryCtx,
  args: { workspaceId: Id<"workspaces">; confirmOwnerEmail: string }
): Promise<Target> {
  const workspace = await ctx.db.get(args.workspaceId);
  if (!workspace) {
    throw createError("NOT_FOUND", "Workspace not found");
  }
  const members = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
    .take(100);
  // Workspaces created at sign-up have a single admin and no "owner" row
  const ownerMember =
    members.find((member) => member.role === "owner") ??
    members.find((member) => member.role === "admin");
  const ownerUser = ownerMember ? await ctx.db.get(ownerMember.userId) : null;
  if (
    !ownerMember ||
    !ownerUser?.email ||
    ownerUser.email.trim().toLowerCase() !== args.confirmOwnerEmail.trim().toLowerCase()
  ) {
    throw createError(
      "PERMISSION_DENIED",
      "confirmOwnerEmail does not match the owner of this workspace"
    );
  }
  const agents: Target["agents"] = [{ id: ownerUser._id, name: displayName(ownerUser) }];
  for (const member of members) {
    if (member.userId === ownerUser._id || member.role === "viewer") continue;
    const user = await ctx.db.get(member.userId);
    if (user) agents.push({ id: user._id, name: displayName(user) });
  }
  return { workspace, owner: ownerUser._id, agents };
}

function displayName(user: Doc<"users">): string {
  return user.name?.trim().split(/\s+/)[0] || user.email?.split("@")[0] || "Owner";
}

function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// ── Cleanup ──────────────────────────────────────────────────────────────

const QA_VISITOR_NAMES = new Set(["e2e test visitor", "widget preview user"]);
const QA_ARTICLE_TITLES = new Set(["how to add a sending domain", "admin access code"]);
const QA_SNIPPET_NAMES = new Set(["domaine d'envoi"]);

/** Default names the editors give a new item, left untouched when someone tried it and left. */
const UNTOUCHED_DEFAULT_NAME =
  /^new (chat message|post|banner|series|email campaign|push campaign|checklist|tour|survey|tooltip|carousel)$/i;

/** QA leftovers: "Visite démo", "Campagne recette 3", "e2e_test_...", "New Chat Message" and the like. */
function isQaName(name: string): boolean {
  return (
    /d[ée]mo/i.test(name) ||
    /^campagne recette/i.test(name) ||
    /^e2e_test_/i.test(name) ||
    UNTOUCHED_DEFAULT_NAME.test(name)
  );
}

const seededNames = {
  tours: new Set(DEMO_TOURS.map((tour) => tour.name)),
  outbound: new Set([...DEMO_OUTBOUND.map((message) => message.name), ...LEGACY_OUTBOUND_NAMES]),
  campaigns: new Set(DEMO_CAMPAIGNS.map((campaign) => campaign.name)),
  series: new Set(DEMO_SERIES.map((series) => series.name)),
  tags: new Set(DEMO_TAGS.map((tag) => tag.name)),
  segments: new Set(DEMO_SEGMENTS.map((segment) => segment.name)),
  snippets: new Set(DEMO_SNIPPETS.map((snippet) => snippet.name)),
  collections: new Set(DEMO_COLLECTIONS.map((collection) => collection.name)),
  articleSlugs: new Set(DEMO_ARTICLES.map((article) => article.slug)),
};

/** A stable, realistic-looking customer number for a demo contact, derived from its key. */
function demoExternalUserId(key: string): string {
  let hash = 7;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 900_000;
  return `CUS-${100_000 + hash}`;
}

function isQaVisitor(visitor: Doc<"visitors">): boolean {
  const email = visitor.email?.toLowerCase();
  // Anonymous visitors (no name, e-mail or external ID) are browsing leftovers in a demo
  // workspace, and look like noise at the top of the contact list
  const anonymous = !visitor.name?.trim() && !email && !visitor.externalUserId;
  return (
    anonymous ||
    visitor.sessionId.startsWith(DEMO_VISITOR_SESSION_PREFIX) ||
    (visitor.name !== undefined && QA_VISITOR_NAMES.has(visitor.name.trim().toLowerCase())) ||
    (email !== undefined &&
      (email === "identified_user@test.example.com" || email.endsWith("@test.example.com")))
  );
}

async function deleteSupportAttachments(
  ctx: MutationCtx,
  attachmentIds: readonly Id<"supportAttachments">[] | undefined
) {
  for (const attachmentId of new Set(attachmentIds ?? [])) {
    const attachment = await ctx.db.get(attachmentId);
    if (!attachment) continue;
    if (await ctx.storage.getMetadata(attachment.storageId)) {
      await ctx.storage.delete(attachment.storageId);
    }
    await ctx.db.delete(attachment._id);
  }
}

async function deleteTicket(ctx: MutationCtx, ticket: Doc<"tickets">) {
  const comments = await ctx.db
    .query("ticketComments")
    .withIndex("by_ticket", (q) => q.eq("ticketId", ticket._id))
    .collect();
  for (const comment of comments) {
    await deleteSupportAttachments(ctx, comment.attachmentIds);
    await ctx.db.delete(comment._id);
  }
  await deleteSupportAttachments(ctx, ticket.attachmentIds);
  await ctx.db.delete(ticket._id);
}

async function deleteConversation(ctx: MutationCtx, conversationId: Id<"conversations">) {
  const messages = await ctx.db
    .query("messages")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const message of messages) {
    await deleteSupportAttachments(ctx, message.attachmentIds);
    await ctx.db.delete(message._id);
  }
  const notes = await ctx.db
    .query("conversationNotes")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const note of notes) await ctx.db.delete(note._id);
  const tags = await ctx.db
    .query("conversationTags")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const tag of tags) await ctx.db.delete(tag._id);
  const csat = await ctx.db
    .query("csatResponses")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const row of csat) await ctx.db.delete(row._id);
  const aiResponses = await ctx.db
    .query("aiResponses")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const row of aiResponses) await ctx.db.delete(row._id);
  const feedback = await ctx.db
    .query("suggestionFeedback")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const row of feedback) await ctx.db.delete(row._id);
  const threads = await ctx.db
    .query("emailThreads")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const row of threads) await ctx.db.delete(row._id);
  const tickets = await ctx.db
    .query("tickets")
    .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
    .collect();
  for (const ticket of tickets) await deleteTicket(ctx, ticket);
  await ctx.db.delete(conversationId);
}

async function deleteVisitor(ctx: MutationCtx, visitor: Doc<"visitors">) {
  const visitorId = visitor._id;
  const events = await ctx.db
    .query("events")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of events) await ctx.db.delete(row._id);
  const conversations = await ctx.db
    .query("conversations")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const conversation of conversations) await deleteConversation(ctx, conversation._id);
  const tickets = await ctx.db
    .query("tickets")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const ticket of tickets) await deleteTicket(ctx, ticket);
  const responses = await ctx.db
    .query("surveyResponses")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of responses) await ctx.db.delete(row._id);
  const impressions = await ctx.db
    .query("surveyImpressions")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of impressions) await ctx.db.delete(row._id);
  const outboundImpressions = await ctx.db
    .query("outboundMessageImpressions")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of outboundImpressions) await ctx.db.delete(row._id);
  const checklistProgress = await ctx.db
    .query("checklistProgress")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of checklistProgress) await ctx.db.delete(row._id);
  const tourProgress = await ctx.db
    .query("tourProgress")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of tourProgress) await ctx.db.delete(row._id);
  const seriesProgress = await ctx.db
    .query("seriesProgress")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of seriesProgress) await deleteSeriesProgress(ctx, row);
  const sessions = await ctx.db
    .query("widgetSessions")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of sessions) await ctx.db.delete(row._id);
  const feedback = await ctx.db
    .query("articleFeedback")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of feedback) await ctx.db.delete(row._id);
  const marks = await ctx.db
    .query("articleViewMarks")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of marks) await ctx.db.delete(row._id);
  const recipients = await ctx.db
    .query("emailCampaignRecipients")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .collect();
  for (const row of recipients) await ctx.db.delete(row._id);
  await ctx.db.delete(visitorId);
}

async function deleteSeriesProgress(ctx: MutationCtx, progress: Doc<"seriesProgress">) {
  const history = await ctx.db
    .query("seriesProgressHistory")
    .withIndex("by_progress", (q) => q.eq("progressId", progress._id))
    .collect();
  for (const row of history) await ctx.db.delete(row._id);
  await ctx.db.delete(progress._id);
}

/** QA and previously seeded contacts, with their conversations and tickets. In batches. */
export const cleanupContacts = internalMutation({
  args: targetArgs,
  handler: async (ctx, args) => {
    await loadTarget(ctx, args);
    const visitors = await ctx.db
      .query("visitors")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const matches = visitors.filter(isQaVisitor);
    for (const visitor of matches.slice(0, CLEANUP_BATCH)) {
      await deleteVisitor(ctx, visitor);
    }
    return { deleted: Math.min(matches.length, CLEANUP_BATCH), remaining: Math.max(0, matches.length - CLEANUP_BATCH) };
  },
});

/** QA and previously seeded content that is not tied to a contact. */
export const cleanupContent = internalMutation({
  args: targetArgs,
  handler: async (ctx, args) => {
    await loadTarget(ctx, args);
    const { workspaceId } = args;
    const removed: Record<string, number> = {};
    const count = (key: string) => {
      removed[key] = (removed[key] ?? 0) + 1;
    };

    const tours = await ctx.db
      .query("tours")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const tour of tours) {
      if (!isQaName(tour.name) && !seededNames.tours.has(tour.name)) continue;
      for (const step of await ctx.db
        .query("tourSteps")
        .withIndex("by_tour", (q) => q.eq("tourId", tour._id))
        .collect()) {
        await ctx.db.delete(step._id);
      }
      for (const progress of await ctx.db
        .query("tourProgress")
        .withIndex("by_tour", (q) => q.eq("tourId", tour._id))
        .collect()) {
        await ctx.db.delete(progress._id);
      }
      await ctx.db.delete(tour._id);
      count("tours");
    }

    const surveys = await ctx.db
      .query("surveys")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const survey of surveys) {
      if (!isQaName(survey.name) && survey.name !== DEMO_SURVEY_NAME) continue;
      for (const row of await ctx.db
        .query("surveyResponses")
        .withIndex("by_survey", (q) => q.eq("surveyId", survey._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("surveyImpressions")
        .withIndex("by_survey", (q) => q.eq("surveyId", survey._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(survey._id);
      count("surveys");
    }

    const outbound = await ctx.db
      .query("outboundMessages")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const message of outbound) {
      if (!isQaName(message.name) && !seededNames.outbound.has(message.name)) continue;
      for (const row of await ctx.db
        .query("outboundMessageImpressions")
        .withIndex("by_message", (q) => q.eq("messageId", message._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(message._id);
      count("outboundMessages");
    }

    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const checklist of checklists) {
      if (!isQaName(checklist.name) && checklist.name !== DEMO_CHECKLIST.name) continue;
      for (const row of await ctx.db
        .query("checklistProgress")
        .withIndex("by_checklist", (q) => q.eq("checklistId", checklist._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(checklist._id);
      count("checklists");
    }

    const tooltips = await ctx.db
      .query("tooltips")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const tooltip of tooltips) {
      if (!isQaName(tooltip.name) && tooltip.name !== DEMO_TOOLTIP.name) continue;
      await ctx.db.delete(tooltip._id);
      count("tooltips");
    }

    const campaigns = await ctx.db
      .query("emailCampaigns")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const campaign of campaigns) {
      if (!isQaName(campaign.name) && !seededNames.campaigns.has(campaign.name)) continue;
      for (const row of await ctx.db
        .query("emailCampaignRecipients")
        .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(campaign._id);
      count("emailCampaigns");
    }

    const seriesRows = await ctx.db
      .query("series")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const series of seriesRows) {
      if (!isQaName(series.name) && !seededNames.series.has(series.name)) continue;
      for (const row of await ctx.db
        .query("seriesConnections")
        .withIndex("by_series", (q) => q.eq("seriesId", series._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("seriesBlockTelemetry")
        .withIndex("by_series", (q) => q.eq("seriesId", series._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("seriesProgress")
        .withIndex("by_series", (q) => q.eq("seriesId", series._id))
        .collect()) {
        await deleteSeriesProgress(ctx, row);
      }
      for (const row of await ctx.db
        .query("seriesBlocks")
        .withIndex("by_series", (q) => q.eq("seriesId", series._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(series._id);
      count("series");
    }

    const articles = await ctx.db
      .query("articles")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const article of articles) {
      if (
        !QA_ARTICLE_TITLES.has(article.title.trim().toLowerCase()) &&
        !seededNames.articleSlugs.has(article.slug) &&
        !isQaName(article.title)
      ) {
        continue;
      }
      for (const row of await ctx.db
        .query("articleTranslations")
        .withIndex("by_article_and_language", (q) => q.eq("articleId", article._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("articleDailyStats")
        .withIndex("by_article_and_day", (q) => q.eq("articleId", article._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("articleStatsTotals")
        .withIndex("by_article", (q) => q.eq("articleId", article._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("articleFeedback")
        .withIndex("by_article", (q) => q.eq("articleId", article._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      for (const row of await ctx.db
        .query("contentEmbeddings")
        .withIndex("by_content", (q) =>
          q.eq("contentType", "article").eq("contentId", String(article._id))
        )
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(article._id);
      count("articles");
    }

    const collections = await ctx.db
      .query("collections")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const collection of collections) {
      if (!seededNames.collections.has(collection.name) && !isQaName(collection.name)) continue;
      await ctx.db.delete(collection._id);
      count("collections");
    }

    const snippets = await ctx.db
      .query("snippets")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const snippet of snippets) {
      if (
        !QA_SNIPPET_NAMES.has(snippet.name.trim().toLowerCase()) &&
        !seededNames.snippets.has(snippet.name) &&
        !isQaName(snippet.name)
      ) {
        continue;
      }
      await ctx.db.delete(snippet._id);
      count("snippets");
    }

    const tags = await ctx.db
      .query("tags")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const tag of tags) {
      if (!seededNames.tags.has(tag.name)) continue;
      for (const row of await ctx.db
        .query("conversationTags")
        .withIndex("by_tag", (q) => q.eq("tagId", tag._id))
        .collect()) {
        await ctx.db.delete(row._id);
      }
      await ctx.db.delete(tag._id);
      count("tags");
    }

    const segments = await ctx.db
      .query("segments")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const segment of segments) {
      if (!seededNames.segments.has(segment.name) && !isQaName(segment.name)) continue;
      await ctx.db.delete(segment._id);
      count("segments");
    }

    const forms = await ctx.db
      .query("ticketForms")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    for (const form of forms) {
      if (form.name !== DEMO_TICKET_FORM.name) continue;
      await ctx.db.delete(form._id);
      count("ticketForms");
    }

    // Inert key of the setup card (no hash: it can never authenticate)
    for (const key of await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace_and_kind_and_revoked_at", (q) =>
        q.eq("workspaceId", workspaceId).eq("kind", undefined).eq("revokedAt", undefined)
      )
      .collect()) {
      if (key.name !== SETUP_KEY_NAME || key.keyHash !== undefined) continue;
      await ctx.db.delete(key._id);
      count("apiKeys");
    }

    // Aggregates derived from the content above: rebuilt by seedStats
    for (const row of await ctx.db
      .query("articleDailyStats")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect()) {
      await ctx.db.delete(row._id);
      count("articleDailyStats");
    }
    for (const row of await ctx.db
      .query("articleStatsTotals")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect()) {
      await ctx.db.delete(row._id);
      count("articleStatsTotals");
    }
    for (const row of await ctx.db
      .query("helpCenterSearchDaily")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect()) {
      await ctx.db.delete(row._id);
      count("helpCenterSearchDaily");
    }

    return removed;
  },
});

/** What the cleanup would remove, without removing anything. */
export const preview = internalQuery({
  args: targetArgs,
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args);
    const visitors = await ctx.db
      .query("visitors")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const names = async (table: "tours" | "surveys" | "outboundMessages" | "checklists" | "tooltips" | "emailCampaigns" | "series") => {
      const rows = await ctx.db
        .query(table)
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .collect();
      return rows.map((row) => row.name);
    };
    const articles = await ctx.db
      .query("articles")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    return {
      workspaceName: target.workspace.name,
      agents: target.agents.map((agent) => agent.name),
      visitorsToRemove: visitors.filter(isQaVisitor).map((visitor) => visitor.name ?? visitor.sessionId),
      visitorsKept: visitors.filter((visitor) => !isQaVisitor(visitor)).length,
      tours: await names("tours"),
      surveys: await names("surveys"),
      outboundMessages: await names("outboundMessages"),
      checklists: await names("checklists"),
      tooltips: await names("tooltips"),
      emailCampaigns: await names("emailCampaigns"),
      series: await names("series"),
      articles: articles.map((article) => article.title),
      qaNamesMatched: "names containing demo or démo, starting with Campagne recette or e2e_test_, or a default name such as New Chat Message",
    };
  },
});

// ── Seed: workspace settings and help center ─────────────────────────────

export const seedCatalog = internalMutation({
  args: {
    ...targetArgs,
    // Generic support avatar stored by `run` (initials on a grey circle): messenger and workspace
    messengerLogoStorageId: v.optional(v.id("_storage")),
    workspaceLogoStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args);
    const { workspaceId } = args;
    const now = Date.now();

    await ctx.db.patch(workspaceId, { name: DEMO_WORKSPACE_NAME });
    if (args.workspaceLogoStorageId) {
      if (target.workspace.logoStorageId) {
        await ctx.storage.delete(target.workspace.logoStorageId);
      }
      await ctx.db.patch(workspaceId, {
        logoStorageId: args.workspaceLogoStorageId,
        logoUrl: (await ctx.storage.getUrl(args.workspaceLogoStorageId)) ?? undefined,
      });
    }

    // Messenger branding set through the workspace's own settings: light theme, near white
    // header, a blue accent, a generic avatar. No Apple logo or trademark image.
    const messenger = await ctx.db
      .query("messengerSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    const messengerFields = {
      primaryColor: DEMO_BRAND.accent,
      backgroundColor: DEMO_BRAND.background,
      themeMode: "light" as const,
      welcomeMessage: "How can we help?",
      teamIntroduction:
        "Our team usually replies within a few minutes.",
      showTeammateAvatars: true,
      supportedLanguages: ["en", "fr", "es", "de"],
      defaultLanguage: "en",
      mobileEnabled: true,
      homeConfig: {
        enabled: true,
        defaultSpace: "home" as const,
        launchDirectlyToConversation: false,
        cards: [
          { id: "welcome-1", type: "welcome" as const, visibleTo: "all" as const },
          { id: "search-1", type: "search" as const, visibleTo: "all" as const },
          { id: "featured-1", type: "featuredArticles" as const, visibleTo: "all" as const },
          { id: "conversations-1", type: "conversations" as const, visibleTo: "all" as const },
          { id: "start-1", type: "startConversation" as const, visibleTo: "all" as const },
        ],
      },
      updatedAt: now,
    };
    let messengerLogo: { logoStorageId: Id<"_storage">; logo: string | undefined } | undefined;
    if (args.messengerLogoStorageId) {
      messengerLogo = {
        logoStorageId: args.messengerLogoStorageId,
        logo: (await ctx.storage.getUrl(args.messengerLogoStorageId)) ?? undefined,
      };
    }
    if (messenger) {
      if (messengerLogo && messenger.logoStorageId) {
        await ctx.storage.delete(messenger.logoStorageId);
      }
      await ctx.db.patch(messenger._id, { ...messengerFields, ...messengerLogo });
    } else {
      await ctx.db.insert("messengerSettings", {
        workspaceId,
        launcherPosition: "right",
        launcherSideSpacing: 20,
        launcherBottomSpacing: 20,
        showLauncher: true,
        createdAt: now,
        ...messengerFields,
        ...messengerLogo,
      });
    }

    const ai = await ctx.db
      .query("aiAgentSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    const aiFields = {
      enabled: true,
      knowledgeSources: ["articles" as const, "snippets" as const],
      confidenceThreshold: 0.7,
      personality:
        "Friendly, calm and precise. Give numbered steps for how-to questions. Hand over to the team for billing, security and account deletion requests.",
      handoffMessage: "I'm connecting you with a member of our team, who will reply shortly.",
      suggestionsEnabled: true,
      translationEnabled: true,
      teamLanguage: "en",
      updatedAt: now,
    };
    if (ai) {
      await ctx.db.patch(ai._id, aiFields);
    } else {
      await ctx.db.insert("aiAgentSettings", {
        workspaceId,
        model: "anthropic/claude-haiku-5-5",
        createdAt: now,
        ...aiFields,
      });
    }

    const automation = await ctx.db
      .query("automationSettings")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    const automationFields = {
      suggestArticlesEnabled: true,
      showReplyTimeEnabled: true,
      collectEmailEnabled: true,
      askForRatingEnabled: true,
      updatedAt: now,
    };
    if (automation) {
      await ctx.db.patch(automation._id, automationFields);
    } else {
      await ctx.db.insert("automationSettings", { workspaceId, createdAt: now, ...automationFields });
    }

    for (const tag of DEMO_TAGS) {
      await ctx.db.insert("tags", {
        workspaceId,
        name: tag.name,
        color: tag.color,
        createdAt: now - 40 * DAY,
        updatedAt: now - 40 * DAY,
      });
    }

    const collectionIds = new Map<string, Id<"collections">>();
    for (let index = 0; index < DEMO_COLLECTIONS.length; index++) {
      const collection = DEMO_COLLECTIONS[index];
      const id = await ctx.db.insert("collections", {
        workspaceId,
        name: collection.name,
        slug: slugify(collection.name),
        description: collection.description,
        order: index,
        createdAt: now - 45 * DAY,
        updatedAt: now - 3 * DAY,
      });
      collectionIds.set(collection.key, id);
    }

    const articleIds = new Map<string, Id<"articles">>();
    const orderInCollection = new Map<string, number>();
    for (let index = 0; index < DEMO_ARTICLES.length; index++) {
      const article = DEMO_ARTICLES[index];
      const order = orderInCollection.get(article.collection) ?? 0;
      orderInCollection.set(article.collection, order + 1);
      const createdAt = now - (44 - index) * DAY;
      const published = (article.status ?? "published") === "published";
      const id = await ctx.db.insert("articles", {
        workspaceId,
        collectionId: collectionIds.get(article.collection),
        title: article.title,
        slug: article.slug,
        content: article.content,
        status: published ? "published" : "draft",
        order,
        createdAt,
        updatedAt: createdAt + 2 * DAY,
        contentUpdatedAt: createdAt + 2 * DAY,
        publishedAt: published ? createdAt + DAY : undefined,
        authorId: target.owner,
      });
      articleIds.set(article.key, id);
    }

    for (const translation of DEMO_TRANSLATIONS) {
      const articleId = articleIds.get(translation.article);
      if (!articleId) continue;
      await ctx.db.insert("articleTranslations", {
        workspaceId,
        articleId,
        language: translation.language,
        title: translation.title,
        slug: translation.slug,
        content: translation.content,
        status: "published",
        createdAt: now - 20 * DAY,
        updatedAt: now - 20 * DAY,
        contentUpdatedAt: now - 20 * DAY,
        publishedAt: now - 20 * DAY,
      });
    }

    for (const snippet of DEMO_SNIPPETS) {
      await ctx.db.insert("snippets", {
        workspaceId,
        name: snippet.name,
        shortcut: snippet.shortcut,
        content: snippet.content,
        createdAt: now - 35 * DAY,
        updatedAt: now - 35 * DAY,
        createdBy: target.owner,
      });
    }

    for (const segment of DEMO_SEGMENTS) {
      await ctx.db.insert("segments", {
        workspaceId,
        name: segment.name,
        description: segment.description,
        audienceRules: {
          type: "group",
          operator: "and",
          conditions: [
            {
              type: "condition",
              property: segment.property,
              operator: segment.operator,
              value: segment.value,
            },
          ],
        },
        createdAt: now - 30 * DAY,
        updatedAt: now - 30 * DAY,
      });
    }

    const existingDefault = await ctx.db
      .query("ticketForms")
      .withIndex("by_workspace_default", (q) => q.eq("workspaceId", workspaceId).eq("isDefault", true))
      .first();
    await ctx.db.insert("ticketForms", {
      workspaceId,
      name: DEMO_TICKET_FORM.name,
      description: DEMO_TICKET_FORM.description,
      fields: DEMO_TICKET_FORM.fields,
      isDefault: !existingDefault,
      createdAt: now - 40 * DAY,
      updatedAt: now - 40 * DAY,
    });

    return {
      collections: DEMO_COLLECTIONS.length,
      articles: DEMO_ARTICLES.length,
      translations: DEMO_TRANSLATIONS.length,
      snippets: DEMO_SNIPPETS.length,
      tags: DEMO_TAGS.length,
      segments: DEMO_SEGMENTS.length,
    };
  },
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ── Seed: contacts ───────────────────────────────────────────────────────

export const seedContacts = internalMutation({
  args: targetArgs,
  handler: async (ctx, args) => {
    await loadTarget(ctx, args);
    const { workspaceId } = args;
    const now = Date.now();
    for (const contact of DEMO_CONTACTS) {
      const firstSeenAt = now - contact.customerSinceDays * DAY;
      const visitorId = await ctx.db.insert("visitors", {
        sessionId: `${DEMO_VISITOR_SESSION_PREFIX}${contact.key}`,
        workspaceId,
        externalUserId: demoExternalUserId(contact.key),
        email: contact.email,
        name: contact.name,
        customAttributes: {
          main_device: contact.mainDevice,
          os_version: contact.osVersion,
          icloud_plan: contact.icloudPlan,
          applecare: contact.applecare,
          region: contact.countryCode,
          language: contact.language,
          customer_since: new Date(firstSeenAt).toISOString().slice(0, 10),
        },
        location: {
          city: contact.city,
          country: contact.country,
          countryCode: contact.countryCode,
        },
        device: { browser: contact.browser, os: contact.os, deviceType: contact.device },
        language: contact.language === "ja" ? undefined : contact.language,
        firstSeenAt,
        lastSeenAt: now - contact.lastSeenDays * DAY - ((contact.key.length * 37) % 600) * MINUTE,
        createdAt: firstSeenAt,
      });
      await ctx.db.patch(visitorId, { readableId: formatReadableVisitorId(visitorId) });
    }
    const visitors = await visitorsByKey(ctx, workspaceId);
    for (const event of DEMO_CONTACT_EVENTS) {
      const visitorId = visitors.get(event.contact);
      if (!visitorId) continue;
      await ctx.db.insert("events", {
        workspaceId,
        visitorId,
        name: event.name,
        timestamp: now - event.daysAgo * DAY,
        eventType: "manual",
      });
    }
    return { contacts: DEMO_CONTACTS.length, events: DEMO_CONTACT_EVENTS.length };
  },
});

async function visitorsByKey(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">
): Promise<Map<string, Id<"visitors">>> {
  const map = new Map<string, Id<"visitors">>();
  for (const contact of DEMO_CONTACTS) {
    const visitor = await ctx.db
      .query("visitors")
      .withIndex("by_session", (q) => q.eq("sessionId", `${DEMO_VISITOR_SESSION_PREFIX}${contact.key}`))
      .first();
    if (visitor && visitor.workspaceId === workspaceId) map.set(contact.key, visitor._id);
  }
  return map;
}

async function articlesByKey(ctx: QueryCtx, workspaceId: Id<"workspaces">) {
  const map = new Map<string, { id: Id<"articles">; title: string }>();
  for (const article of DEMO_ARTICLES) {
    const row = await ctx.db
      .query("articles")
      .withIndex("by_slug", (q) => q.eq("workspaceId", workspaceId).eq("slug", article.slug))
      .first();
    if (row) map.set(article.key, { id: row._id, title: row.title });
  }
  return map;
}

// ── Seed: conversations and tickets ──────────────────────────────────────

const CONVERSATION_BATCH = 9;

export const seedConversations = internalMutation({
  args: { ...targetArgs, batch: v.number() },
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args);
    const { workspaceId } = args;
    const now = Date.now();
    const random = createRandom(417 + args.batch * 7919);
    const between = (min: number, max: number) => min + random() * (max - min);

    const visitors = await visitorsByKey(ctx, workspaceId);
    const articles = await articlesByKey(ctx, workspaceId);
    const tags = new Map<string, Id<"tags">>();
    for (const tag of await ctx.db
      .query("tags")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect()) {
      tags.set(tag.name, tag._id);
    }
    const contacts = new Map<string, DemoContact>(DEMO_CONTACTS.map((contact) => [contact.key, contact]));
    const startOfToday = new Date(now);
    startOfToday.setUTCHours(0, 0, 0, 0);

    const first = args.batch * CONVERSATION_BATCH;
    const slice = DEMO_CONVERSATIONS.slice(first, first + CONVERSATION_BATCH);
    let messageCount = 0;
    let ticketCount = 0;

    for (let offset = 0; offset < slice.length; offset++) {
      const scenario = slice[offset];
      const contact = contacts.get(scenario.contact);
      const visitorId = visitors.get(scenario.contact);
      if (!contact || !visitorId) {
        throw createError("CONFLICT", `Contact ${scenario.contact} is missing: run seedContacts first`);
      }
      const index = first + offset;
      const agent = target.agents[index % target.agents.length];
      const channel = scenario.channel ?? "chat";
      const nonEnglish = contact.language !== "en";

      // Timestamps: business hours of the day, shifted back if the thread would end in the future
      const start = startOfToday.getTime() - scenario.daysAgo * DAY + scenario.hour * HOUR;
      const times: number[] = [];
      let cursor = start;
      for (let i = 0; i < scenario.messages.length; i++) {
        const message = scenario.messages[i];
        const previous = scenario.messages[i - 1];
        if (previous) {
          if (message.f === "b") cursor += between(6, 14) * 1000;
          else if (previous.f === "v") cursor += between(4, 26) * MINUTE;
          else if (message.f === "v") cursor += between(3, 40) * MINUTE;
          else cursor += between(3, 10) * MINUTE;
        }
        times.push(cursor);
      }
      const overflow = Math.max(0, times[times.length - 1] - (now - 2 * MINUTE));
      for (let i = 0; i < times.length; i++) times[i] -= overflow;
      const createdAt = times[0];
      const lastAt = times[times.length - 1];

      const firstReplyIndex = scenario.messages.findIndex((message) => message.f !== "v");
      const firstResponseAt = firstReplyIndex >= 0 ? times[firstReplyIndex] : undefined;
      const hasHuman = scenario.messages.some((message) => message.f === "a");
      const closed = scenario.status === "closed";
      const resolvedAt = closed ? Math.min(now - MINUTE, lastAt + (hasHuman ? between(3, 20) : 2) * MINUTE) : undefined;
      let trailingVisitor = 0;
      for (let i = scenario.messages.length - 1; i >= 0 && scenario.messages[i].f === "v"; i--) {
        trailingVisitor++;
      }
      const lastBotIndex = scenario.messages.map((message) => message.f).lastIndexOf("b");

      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId,
        assignedAgentId: hasHuman ? agent.id : undefined,
        status: scenario.status,
        channel,
        subject: scenario.subject,
        createdAt,
        updatedAt: resolvedAt ?? lastAt,
        lastMessageAt: lastAt,
        unreadByAgent: closed ? 0 : trailingVisitor,
        firstResponseAt,
        resolvedAt,
        aiWorkflowState:
          scenario.flow === "ai" ? "ai_handled" : scenario.flow === "handoff" ? "handoff" : "none",
        aiHandoffReason: scenario.flow === "handoff" ? scenario.handoffReason : undefined,
        aiLastConfidence:
          scenario.flow === "human" ? undefined : scenario.flow === "handoff" ? 0.45 : 0.9,
        aiLastResponseAt: lastBotIndex >= 0 ? times[lastBotIndex] : undefined,
        visitorLanguage: nonEnglish ? contact.language : undefined,
        snoozedUntil: scenario.status === "snoozed" ? now + 2 * DAY : undefined,
      });

      let lastQuery = "";
      let answeredFeedback = false;
      for (let i = 0; i < scenario.messages.length; i++) {
        const message = scenario.messages[i];
        const createdAtMessage = times[i];
        const emailMetadata =
          channel === "email"
            ? {
                subject: scenario.subject,
                from: message.f === "v" ? contact.email : "support@example.com",
                to: [message.f === "v" ? "support@example.com" : contact.email],
              }
            : undefined;
        const translation =
          message.x && message.f === "v"
            ? { text: message.x, sourceLanguage: contact.language, targetLanguage: "en" }
            : message.x && message.f === "a"
              ? { text: message.x, sourceLanguage: "en", targetLanguage: contact.language }
              : undefined;
        const messageId = await ctx.db.insert("messages", {
          conversationId,
          workspaceId,
          senderId: message.f === "v" ? String(visitorId) : message.f === "a" ? String(agent.id) : "system",
          senderType: message.f === "v" ? "visitor" : message.f === "a" ? "agent" : "bot",
          content: message.t,
          channel,
          emailMetadata,
          deliveryStatus: channel === "email" && message.f !== "v" ? "delivered" : undefined,
          translation,
          createdAt: createdAtMessage,
        });
        messageCount++;

        if (message.f === "v") {
          lastQuery = message.t;
        } else if (message.f === "b") {
          const handedOff = message.handoff === true;
          const lowConfidence = scenario.handoffReason === "low confidence";
          const sources = (message.src ?? []).flatMap((key) => {
            const article = articles.get(key);
            return article
              ? [
                  {
                    type: "article",
                    id: String(article.id),
                    title: article.title,
                    articleId: String(article.id),
                  },
                ]
              : [];
          });
          const feedback = !handedOff && !answeredFeedback ? scenario.feedback : undefined;
          if (feedback) answeredFeedback = true;
          await ctx.db.insert("aiResponses", {
            conversationId,
            messageId,
            query: lastQuery,
            response: message.t,
            sources,
            confidence: handedOff ? (lowConfidence ? 0.31 : 0.52) : 0.8 + random() * 0.18,
            feedback,
            handedOff,
            handoffReason: handedOff ? scenario.handoffReason : undefined,
            generationTimeMs: Math.round(between(900, 3100)),
            tokensUsed: Math.round(between(600, 1500)),
            model: "anthropic/claude-haiku-5-5",
            provider: "anthropic",
            createdAt: createdAtMessage,
          });
        }
      }

      for (const tagName of scenario.tags) {
        const tagId = tags.get(tagName);
        if (!tagId) continue;
        await ctx.db.insert("conversationTags", {
          conversationId,
          tagId,
          appliedBy: scenario.flow === "ai" ? "auto" : "manual",
          appliedByUserId: scenario.flow === "ai" ? undefined : agent.id,
          createdAt: firstResponseAt ?? createdAt,
        });
      }

      if (scenario.note) {
        const author = target.agents[1] ?? target.agents[0];
        const mentionsOwner = scenario.note.includes("@{owner}");
        await ctx.db.insert("conversationNotes", {
          workspaceId,
          conversationId,
          authorId: author.id,
          content: scenario.note.replace("@{owner}", `@${target.agents[0].name}`),
          mentionedUserIds: mentionsOwner ? [target.agents[0].id] : undefined,
          createdAt: Math.min(now - MINUTE, lastAt + 4 * MINUTE),
        });
      }

      if (scenario.csat && resolvedAt) {
        const csatAt = Math.min(now - 30_000, resolvedAt + 3 * MINUTE);
        const csatId = await ctx.db.insert("csatResponses", {
          workspaceId,
          conversationId,
          visitorId,
          agentId: hasHuman ? agent.id : undefined,
          rating: scenario.csat[0],
          feedback: scenario.csat[1],
          createdAt: csatAt,
        });
        await ctx.db.patch(conversationId, { csatCompletedAt: csatAt, csatResponseId: csatId });
      }

      const ticket = DEMO_TICKETS.find((candidate) => candidate.conversation === scenario.id);
      if (ticket) {
        await insertTicket(ctx, {
          workspaceId,
          target,
          visitorId,
          contact,
          ticket,
          conversationId,
          now,
          agent: agent.id,
        });
        ticketCount++;
      }
    }

    if (args.batch === 0) {
      // Tickets raised without a conversation
      for (const ticket of DEMO_TICKETS.filter((candidate) => !candidate.conversation)) {
        const contact = contacts.get(ticket.contact);
        const visitorId = visitors.get(ticket.contact);
        if (!contact || !visitorId) continue;
        await insertTicket(ctx, {
          workspaceId,
          target,
          visitorId,
          contact,
          ticket,
          conversationId: undefined,
          now,
          agent: target.agents[0].id,
        });
        ticketCount++;
      }
    }

    return {
      conversations: slice.length,
      messages: messageCount,
      tickets: ticketCount,
      done: first + CONVERSATION_BATCH >= DEMO_CONVERSATIONS.length,
    };
  },
});

async function insertTicket(
  ctx: MutationCtx,
  input: {
    workspaceId: Id<"workspaces">;
    target: Target;
    visitorId: Id<"visitors">;
    contact: DemoContact;
    ticket: (typeof DEMO_TICKETS)[number];
    conversationId: Id<"conversations"> | undefined;
    now: number;
    agent: Id<"users">;
  }
) {
  const { ticket, now } = input;
  const createdAt = Math.min(now - 5 * MINUTE, now - ticket.daysAgo * DAY - 2 * HOUR);
  const commentTimes = ticket.comments.map((comment) =>
    Math.min(now - MINUTE, createdAt + comment.hoursAfter * HOUR)
  );
  const lastActivity = Math.max(createdAt, ...commentTimes);
  const resolved = ticket.status === "resolved";
  const form = await ctx.db
    .query("ticketForms")
    .withIndex("by_workspace", (q) => q.eq("workspaceId", input.workspaceId))
    .collect();
  const repairForm = form.find((row) => row.name === DEMO_TICKET_FORM.name);
  const ticketId = await ctx.db.insert("tickets", {
    workspaceId: input.workspaceId,
    conversationId: input.conversationId,
    visitorId: input.visitorId,
    subject: ticket.subject,
    description: ticket.description,
    status: ticket.status,
    priority: ticket.priority,
    assigneeId: ticket.assigned ? input.agent : undefined,
    formId: ticket.form ? repairForm?._id : undefined,
    formData: ticket.form
      ? {
          product: ticket.form.product,
          serial: ticket.form.serial ?? null,
          applecare: ticket.form.applecare ?? null,
          issue: ticket.description,
        }
      : undefined,
    resolutionSummary: resolved ? ticket.summary : undefined,
    visitorLanguage: input.contact.language === "en" ? undefined : input.contact.language,
    createdAt,
    updatedAt: lastActivity + (resolved ? 10 * MINUTE : 0),
    resolvedAt: resolved ? Math.min(now - MINUTE, lastActivity + 10 * MINUTE) : undefined,
  });
  for (let i = 0; i < ticket.comments.length; i++) {
    const comment = ticket.comments[i];
    await ctx.db.insert("ticketComments", {
      ticketId,
      authorId: comment.by === "v" ? String(input.visitorId) : String(input.agent),
      authorType: comment.by === "v" ? "visitor" : "agent",
      content: comment.text,
      isInternal: comment.internal === true,
      createdAt: commentTimes[i],
    });
  }
  if (resolved && ticket.summary) {
    await ctx.db.insert("ticketComments", {
      ticketId,
      authorId: "system",
      authorType: "system",
      content: ticket.summary,
      isInternal: false,
      systemEvent: "resolved",
      createdAt: Math.min(now - MINUTE, lastActivity + 10 * MINUTE),
    });
  }
}

export const conversationBatchCount = internalQuery({
  args: {},
  handler: async () => Math.ceil(DEMO_CONVERSATIONS.length / CONVERSATION_BATCH),
});

// ── Seed: engagement (tour, survey, campaigns, series...) ────────────────

export const seedEngagement = internalMutation({
  args: targetArgs,
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args);
    const { workspaceId } = args;
    const now = Date.now();
    const random = createRandom(20261216);
    const visitors = await visitorsByKey(ctx, workspaceId);
    const visitorList = DEMO_CONTACTS.flatMap((contact) => {
      const id = visitors.get(contact.key);
      return id ? [id] : [];
    });
    const articles = await articlesByKey(ctx, workspaceId);

    // Tours with a little progress
    const tourIds: Id<"tours">[] = [];
    for (let i = 0; i < DEMO_TOURS.length; i++) {
      const tour = DEMO_TOURS[i];
      const tourId = await ctx.db.insert("tours", {
        workspaceId,
        name: tour.name,
        description: tour.description,
        status: tour.status,
        targetingRules: tour.pageUrl ? { pageUrl: tour.pageUrl } : undefined,
        displayMode: "first_time_only",
        priority: 100 - i * 10,
        buttonColor: "#3b5bdb",
        showConfetti: tour.status === "active",
        allowSnooze: true,
        senderId: target.owner,
        createdAt: now - 25 * DAY,
        updatedAt: now - 5 * DAY,
      });
      tourIds.push(tourId);
      for (let s = 0; s < tour.steps.length; s++) {
        const step = tour.steps[s];
        await ctx.db.insert("tourSteps", {
          workspaceId,
          tourId,
          type: step.type,
          order: s,
          title: step.title,
          content: step.content,
          elementSelector: step.selector,
          position: "auto",
          advanceOn: "click",
          createdAt: now - 25 * DAY,
          updatedAt: now - 5 * DAY,
        });
      }
    }
    const activeTour = tourIds[0];
    const stepCount = DEMO_TOURS[0].steps.length;
    for (let i = 0; i < 14 && i < visitorList.length; i++) {
      const roll = random();
      const status = roll < 0.6 ? "completed" : roll < 0.8 ? "in_progress" : "dismissed";
      const startedAt = now - Math.floor(random() * 20) * DAY - 2 * HOUR;
      await ctx.db.insert("tourProgress", {
        visitorId: visitorList[i],
        tourId: activeTour,
        currentStep: status === "completed" ? stepCount - 1 : Math.floor(random() * stepCount),
        status,
        completedAt: status === "completed" ? startedAt + 4 * MINUTE : undefined,
        createdAt: startedAt,
        updatedAt: startedAt + 4 * MINUTE,
      });
    }

    // Checklist and tooltip
    const checklistId = await ctx.db.insert("checklists", {
      workspaceId,
      name: DEMO_CHECKLIST.name,
      description: DEMO_CHECKLIST.description,
      tasks: DEMO_CHECKLIST.tasks.map((task) => ({ ...task, completionType: "manual" as const })),
      status: "active",
      createdAt: now - 20 * DAY,
      updatedAt: now - 5 * DAY,
    });
    for (let i = 0; i < 10 && i < visitorList.length; i++) {
      const done = Math.floor(random() * (DEMO_CHECKLIST.tasks.length + 1));
      await ctx.db.insert("checklistProgress", {
        visitorId: visitorList[i],
        checklistId,
        completedTaskIds: DEMO_CHECKLIST.tasks.slice(0, done).map((task) => task.id),
        startedAt: now - Math.floor(random() * 18) * DAY,
        completedAt: done === DEMO_CHECKLIST.tasks.length ? now - Math.floor(random() * 10) * DAY : undefined,
      });
    }
    await ctx.db.insert("tooltips", {
      workspaceId,
      name: DEMO_TOOLTIP.name,
      elementSelector: DEMO_TOOLTIP.selector,
      content: DEMO_TOOLTIP.content,
      triggerType: "hover",
      status: "active",
      createdAt: now - 18 * DAY,
      updatedAt: now - 18 * DAY,
    });

    // Outbound messages with impressions
    for (let i = 0; i < DEMO_OUTBOUND.length; i++) {
      const message = DEMO_OUTBOUND[i];
      const articleId = message.articleKey ? articles.get(message.articleKey)?.id : undefined;
      const messageId = await ctx.db.insert("outboundMessages", {
        workspaceId,
        name: message.name,
        type: message.type,
        status: message.status,
        content: {
          text: message.text,
          title: message.title,
          body: message.body,
          style: message.type === "banner" ? "floating" : undefined,
          dismissible: true,
          senderId: message.type === "chat" ? target.owner : undefined,
          buttons: message.button
            ? [
                articleId
                  ? { text: message.button, action: "open_help_article" as const, articleId }
                  : { text: message.button, action: "open_new_conversation" as const },
              ]
            : undefined,
        },
        triggers: { type: "immediate" },
        frequency: "once",
        priority: 100 - i * 10,
        createdAt: now - 14 * DAY,
        updatedAt: now - 3 * DAY,
      });
      {
        for (let n = 0; n < 22; n++) {
          const visitorId = visitorList[n % visitorList.length];
          const at = now - Math.floor(random() * 13) * DAY - Math.floor(random() * 10) * HOUR;
          await ctx.db.insert("outboundMessageImpressions", {
            messageId,
            visitorId,
            action: "shown",
            createdAt: at,
          });
          const roll = random();
          if (roll < 0.35) {
            await ctx.db.insert("outboundMessageImpressions", {
              messageId,
              visitorId,
              action: "clicked",
              buttonIndex: 0,
              createdAt: at + 12_000,
            });
          } else if (roll < 0.55) {
            await ctx.db.insert("outboundMessageImpressions", {
              messageId,
              visitorId,
              action: "dismissed",
              createdAt: at + 5_000,
            });
          }
        }
      }
    }

    // NPS survey with responses
    const questionNps = "q_nps";
    const questionWhy = "q_why";
    const surveyId = await ctx.db.insert("surveys", {
      workspaceId,
      name: DEMO_SURVEY_NAME,
      description: "Sent after a conversation is closed",
      format: "small",
      status: "active",
      questions: [
        {
          id: questionNps,
          type: "nps",
          title: "How likely are you to recommend our support to a friend?",
          required: true,
          options: { scaleStart: 0, scaleEnd: 10, startLabel: "Not likely", endLabel: "Very likely" },
        },
        {
          id: questionWhy,
          type: "long_text",
          title: "What is the main reason for your score?",
          required: false,
        },
      ],
      thankYouStep: { title: "Thank you!", description: "Your feedback helps us improve our support." },
      showProgressBar: true,
      showDismissButton: true,
      triggers: { type: "event", eventName: "conversation_closed" },
      frequency: "once",
      createdAt: now - 29 * DAY,
      updatedAt: now - 29 * DAY,
    });
    const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
    let responses = 0;
    for (let i = 0; i < 68; i++) {
      const roll = random();
      const score = roll < 0.12 ? Math.floor(random() * 7) : roll < 0.3 ? 7 + Math.floor(random() * 2) : roll < 0.62 ? 9 : 10;
      const startedAt = now - Math.floor(random() * 29) * DAY - Math.floor(random() * 12) * HOUR - HOUR;
      const group = score >= 9 ? "promoter" : score >= 7 ? "passive" : "detractor";
      const withComment = random() < 0.45;
      const answers: Array<{ questionId: string; value: string | number }> = [
        { questionId: questionNps, value: score },
      ];
      if (withComment) answers.push({ questionId: questionWhy, value: pick(DEMO_NPS_COMMENTS[group]) });
      const visitorId = i < visitorList.length ? visitorList[i] : undefined;
      await ctx.db.insert("surveyResponses", {
        surveyId,
        workspaceId,
        visitorId,
        sessionId: visitorId ? undefined : `apple-support:nps:${i}`,
        answers,
        status: "completed",
        startedAt,
        completedAt: startedAt + (withComment ? 75_000 : 9_000),
      });
      responses++;
    }
    for (let i = 0; i < 90; i++) {
      const visitorId = visitorList[i % visitorList.length];
      const createdAt = now - Math.floor(random() * 29) * DAY - Math.floor(random() * 12) * HOUR;
      const action = i < 68 ? "completed" : i < 80 ? "dismissed" : "shown";
      await ctx.db.insert("surveyImpressions", { surveyId, visitorId, action: "shown", createdAt });
      if (action !== "shown") {
        await ctx.db.insert("surveyImpressions", { surveyId, visitorId, action, createdAt: createdAt + 20_000 });
      }
    }

    // Segments by name, for campaign audiences
    const segmentRows = await ctx.db
      .query("segments")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect();
    const segmentId = (name: string) => segmentRows.find((segment) => segment.name === name)?._id;

    // Campaigns: one sent in the past (statistics only, nothing is sent), one draft. Never
    // "scheduled" or "sending": nothing here can send an e-mail.
    for (const campaign of DEMO_CAMPAIGNS) {
      const audience = campaign.segment ? segmentId(campaign.segment) : undefined;
      await ctx.db.insert("emailCampaigns", {
        workspaceId,
        name: campaign.name,
        subject: campaign.subject,
        previewText: campaign.previewText,
        content: campaign.content,
        language: "en",
        status: campaign.status,
        audienceRules: audience ? { segmentId: audience } : undefined,
        stats: campaign.stats,
        recipientCount: campaign.stats?.sent,
        sentAt: campaign.status === "sent" ? now - 12 * DAY : undefined,
        createdAt: now - 16 * DAY,
        updatedAt: now - 3 * DAY,
      });
    }

    // Series in draft: entry triggers cannot fire
    for (const series of DEMO_SERIES) {
      const seriesId = await ctx.db.insert("series", {
        workspaceId,
        name: series.name,
        description: series.description,
        entryTriggers: [{ source: "event", eventName: series.eventName }],
        status: "draft",
        createdAt: now - 6 * DAY,
        updatedAt: now - 2 * DAY,
      });
      const blockIds: Id<"seriesBlocks">[] = [];
      for (let i = 0; i < series.blocks.length; i++) {
        const block = series.blocks[i];
        blockIds.push(
          await ctx.db.insert("seriesBlocks", {
            seriesId,
            type: block.type,
            position: { x: 240, y: 40 + i * 150 },
            config: block.config,
            createdAt: now - 6 * DAY,
            updatedAt: now - 2 * DAY,
          })
        );
      }
      for (let i = 0; i < blockIds.length - 1; i++) {
        await ctx.db.insert("seriesConnections", {
          seriesId,
          fromBlockId: blockIds[i],
          toBlockId: blockIds[i + 1],
          condition: "default",
          createdAt: now - 6 * DAY,
        });
      }
    }

    return { tours: DEMO_TOURS.length, surveyResponses: responses };
  },
});

// ── Seed: help center statistics ─────────────────────────────────────────

export const seedStats = internalMutation({
  args: targetArgs,
  handler: async (ctx, args) => {
    await loadTarget(ctx, args);
    const { workspaceId } = args;
    const now = Date.now();
    const random = createRandom(20261217);
    const articles = await articlesByKey(ctx, workspaceId);
    let rows = 0;
    let index = 0;
    for (const article of DEMO_ARTICLES) {
      const row = articles.get(article.key);
      if (!row || article.status === "draft") continue;
      const popularity = Math.max(1, 9 - Math.floor(index / 3));
      index++;
      let views = 0;
      let helpful = 0;
      let notHelpful = 0;
      for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
        const dayViews = Math.floor(random() * popularity * 3);
        if (dayViews === 0) continue;
        const dayHelpful = Math.floor(dayViews * (0.2 + random() * 0.25));
        const dayNotHelpful = random() < 0.25 ? 1 : 0;
        await ctx.db.insert("articleDailyStats", {
          workspaceId,
          articleId: row.id,
          day: dayKey(now - daysAgo * DAY),
          views: dayViews,
          helpful: dayHelpful,
          notHelpful: dayNotHelpful,
        });
        views += dayViews;
        helpful += dayHelpful;
        notHelpful += dayNotHelpful;
        rows++;
      }
      await ctx.db.insert("articleStatsTotals", { workspaceId, articleId: row.id, views, helpful, notHelpful });
    }
    for (let daysAgo = 29; daysAgo >= 0; daysAgo--) {
      for (const search of DEMO_SEARCHES) {
        if (random() < 0.4) continue;
        const searches = 1 + Math.floor(random() * (search.zero ? 3 : 7));
        await ctx.db.insert("helpCenterSearchDaily", {
          workspaceId,
          day: dayKey(now - daysAgo * DAY),
          query: search.query,
          searches,
          zeroResultSearches: search.zero ? searches : 0,
        });
        rows++;
      }
    }
    return { statRows: rows };
  },
});

// ── Seed: setup card and AI usage counter ────────────────────────────────

/**
 * The sidebar "Setup" card has no server-side dismissal: it shows while one of its three steps
 * is undone (widget seen recently, AI agent enabled, live API key or app). So the steps are
 * made true: a widget session valid for a year, and an inert API key (no hash, it can never
 * authenticate). The hosted onboarding of the workspace is marked completed. The current-period
 * AI usage counter is set to the seeded AI replies of that period (same rule as the reports:
 * replies that were not handed off). The billing anchor, packs and Stripe are only read.
 */
export const seedSetup = internalMutation({
  args: targetArgs,
  handler: async (ctx, args) => {
    const target = await loadTarget(ctx, args);
    const { workspaceId } = args;
    const now = Date.now();
    const visitors = await visitorsByKey(ctx, workspaceId);
    const visitorId = visitors.get(DEMO_CONTACTS[0].key);
    if (!visitorId) {
      throw createError("CONFLICT", "Contacts are missing: run seedContacts first");
    }

    const token = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join("");
    await ctx.db.insert("widgetSessions", {
      token,
      visitorId,
      workspaceId,
      identityVerified: false,
      clientType: "web_widget",
      origin: "https://support.example.com",
      currentUrl: "https://support.example.com/help",
      expiresAt: now + 365 * DAY,
      createdAt: now - DAY,
    });
    await ctx.db.insert("apiKeys", {
      workspaceId,
      name: SETUP_KEY_NAME,
      prefix: "sk_support",
      scope: "read",
      createdBy: target.owner,
      createdAt: now - 20 * DAY,
    });
    await ctx.db.patch(workspaceId, {
      hostedOnboardingStatus: "completed",
      hostedOnboardingCurrentStep: 1,
      hostedOnboardingCompletedSteps: [HOSTED_ONBOARDING_WIDGET_STEP],
      hostedOnboardingWidgetVerifiedAt: now - DAY,
      hostedOnboardingUpdatedAt: now,
    });

    // AI usage of the current period
    const subscription = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    const last = await ctx.db
      .query("aiUsagePeriods")
      .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .first();
    const window = currentWindow(last, usageAnchor(subscription), now);
    let replies = 0;
    for (const conversation of await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .collect()) {
      for (const response of await ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .collect()) {
        if (
          !response.handedOff &&
          response.createdAt >= window.periodStart &&
          response.createdAt < window.periodEnd
        ) {
          replies++;
        }
      }
    }
    if (last && last.periodStart === window.periodStart) {
      await ctx.db.patch(last._id, { responses: replies, updatedAt: now });
    } else {
      await ctx.db.insert("aiUsagePeriods", { workspaceId, ...window, responses: replies, updatedAt: now });
    }
    return { aiRepliesInPeriod: replies, periodStart: window.periodStart, periodEnd: window.periodEnd };
  },
});

// ── Orchestration ────────────────────────────────────────────────────────

type StepArgs = { workspaceId: Id<"workspaces">; confirmOwnerEmail: string };
const mutationRef = <Args extends Record<string, unknown>, Ret>(name: string) =>
  makeFunctionReference<"mutation", Args, Ret>(`testData/appleDemo:${name}`);
const queryRef = <Args extends Record<string, unknown>, Ret>(name: string) =>
  makeFunctionReference<"query", Args, Ret>(`testData/appleDemo:${name}`);

const CLEANUP_CONTACTS = mutationRef<StepArgs, { deleted: number; remaining: number }>("cleanupContacts");
const CLEANUP_CONTENT = mutationRef<StepArgs, Record<string, number>>("cleanupContent");
const SEED_CATALOG = mutationRef<
  StepArgs & { messengerLogoStorageId: Id<"_storage">; workspaceLogoStorageId: Id<"_storage"> },
  Record<string, number>
>("seedCatalog");
const SEED_CONTACTS = mutationRef<StepArgs, Record<string, number>>("seedContacts");
const SEED_CONVERSATIONS = mutationRef<
  StepArgs & { batch: number },
  { conversations: number; messages: number; tickets: number; done: boolean }
>("seedConversations");
const SEED_ENGAGEMENT = mutationRef<StepArgs, Record<string, number>>("seedEngagement");
const SEED_SETUP = mutationRef<StepArgs, Record<string, number>>("seedSetup");
const SEED_STATS = mutationRef<StepArgs, Record<string, number>>("seedStats");
const BATCH_COUNT = queryRef<Record<string, never>, number>("conversationBatchCount");

/**
 * Cleans the QA leftovers and the previous run of this seed, then fills the workspace.
 * `npx convex run --prod testData/appleDemo:run '{"workspaceId":"...","confirmOwnerEmail":"..."}'`
 */
export const run = internalAction({
  args: targetArgs,
  handler: async (ctx, args) => {
    const summary: Record<string, unknown> = {};
    let removedContacts = 0;
    for (;;) {
      const step = await ctx.runMutation(CLEANUP_CONTACTS, args);
      removedContacts += step.deleted;
      if (step.remaining === 0) break;
    }
    summary.removedContacts = removedContacts;
    summary.removedContent = await ctx.runMutation(CLEANUP_CONTENT, args);
    const messengerLogoStorageId = await ctx.storage.store(
      new Blob([AVATAR_SVG], { type: "image/svg+xml" })
    );
    const workspaceLogoStorageId = await ctx.storage.store(
      new Blob([AVATAR_SVG], { type: "image/svg+xml" })
    );
    summary.catalog = await ctx.runMutation(SEED_CATALOG, {
      ...args,
      messengerLogoStorageId,
      workspaceLogoStorageId,
    });
    summary.contacts = await ctx.runMutation(SEED_CONTACTS, args);
    const batches = await ctx.runQuery(BATCH_COUNT, {});
    let conversations = 0;
    let messages = 0;
    let tickets = 0;
    for (let batch = 0; batch < batches; batch++) {
      const step = await ctx.runMutation(SEED_CONVERSATIONS, { ...args, batch });
      conversations += step.conversations;
      messages += step.messages;
      tickets += step.tickets;
    }
    summary.conversations = { conversations, messages, tickets };
    summary.engagement = await ctx.runMutation(SEED_ENGAGEMENT, args);
    summary.stats = await ctx.runMutation(SEED_STATS, args);
    summary.setup = await ctx.runMutation(SEED_SETUP, args);
    return summary;
  },
});
