import { v } from "convex/values";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";
import {
  isKirakoContactSyncConfigured,
  readKirakoWorkspaceIdEnv,
} from "./lib/kirakoContactSync";
import { emitContactDeleted } from "./webhooks/emit";

/**
 * Deletion of a visitor's data or of a whole workspace (#60).
 *
 * The data can span many tables and thousands of documents, more than one mutation may write.
 * A deletion is a `dataDeletionJobs` row worked through in batches by `runJob`, which
 * reschedules itself until every step is done. Each step lists the documents of one table for
 * the deleted scope and deletes them, with their children and stored files first.
 *
 * Kept on purpose when a workspace is deleted: `workspaceSubscriptions`, `aiReplyPacks` and
 * `emailCreditPacks`, accounting records kept 10 years (privacy policy, A.5). They hold no
 * visitor data.
 */

// Documents and files deleted per mutation, well under Convex's per-transaction limits
const WRITE_BUDGET = 400;
const PAGE_SIZE = 100;

type Ctx = MutationCtx;
type Budget = { left: number; deleted: number };
// A step's cleanup runs before the document is deleted. It returns false when it ran out of
// budget before finishing, and "kept" when the document must stay (it no longer matches).
type CleanupResult = boolean | "kept";
type Cleanup<T extends TableNames> = (
  ctx: Ctx,
  doc: Doc<T>,
  budget: Budget
) => Promise<CleanupResult>;

// Cleanup of a child document: true once done, false when out of budget
type ChildCleanup<T extends TableNames> = (
  ctx: Ctx,
  doc: Doc<T>,
  budget: Budget
) => Promise<boolean>;

type Step = {
  name: string;
  take: (ctx: Ctx, count: number) => Promise<Array<{ _id: Id<TableNames> }>>;
  cleanup?: (ctx: Ctx, doc: { _id: Id<TableNames> }, budget: Budget) => Promise<CleanupResult>;
  // Budget used by each document of a table of large documents, so that a mutation stays
  // well under the 16 MiB it may read
  cost?: number;
};

function step<T extends TableNames>(
  name: T,
  take: (ctx: Ctx, count: number) => Promise<Array<Doc<T>>>,
  cleanup?: Cleanup<T>,
  cost?: number
): Step {
  return {
    name,
    take: take as Step["take"],
    cleanup: cleanup as Step["cleanup"],
    ...(cost !== undefined ? { cost } : {}),
  };
}

// A webhook event holds up to 64 KB: 66 at most per mutation (about 4 MB)
const WEBHOOK_EVENT_COST = 6;

async function deleteStoredFile(ctx: Ctx, storageId: Id<"_storage">, budget: Budget) {
  if (await ctx.db.system.get(storageId)) {
    await ctx.storage.delete(storageId);
    budget.left -= 1;
    budget.deleted += 1;
  }
}

/** Delete the documents a query returns, a page at a time. True once none is left. */
async function drain<D extends { _id: Id<TableNames> }>(
  ctx: Ctx,
  budget: Budget,
  take: (count: number) => Promise<D[]>,
  beforeDelete?: (doc: D) => Promise<boolean>
): Promise<boolean> {
  while (budget.left > 0) {
    const docs = await take(Math.min(PAGE_SIZE, budget.left));
    for (const doc of docs) {
      if (beforeDelete && !(await beforeDelete(doc))) {
        return false;
      }
      if (budget.left <= 0) {
        return false;
      }
      await ctx.db.delete(doc._id);
      budget.left -= 1;
      budget.deleted += 1;
    }
    if (docs.length === 0) {
      return true;
    }
  }
  return false;
}

// ── Children shared by both scopes ───────────────────────────────────

async function deleteAttachments(
  ctx: Ctx,
  budget: Budget,
  take: (count: number) => Promise<Array<Doc<"supportAttachments">>>
): Promise<boolean> {
  return await drain(ctx, budget, take, async (attachment) => {
    await deleteStoredFile(ctx, attachment.storageId, budget);
    return budget.left > 0;
  });
}

const cleanupMessage: ChildCleanup<"messages"> = async (ctx, message, budget) => {
  const translationsDone = await drain(ctx, budget, (n) =>
    ctx.db
      .query("messageTranslations")
      .withIndex("by_message", (q) => q.eq("messageId", message._id))
      .take(n)
  );
  if (!translationsDone) return false;
  const attachmentsDone = await deleteAttachments(ctx, budget, (n) =>
    ctx.db
      .query("supportAttachments")
      .withIndex("by_message", (q) => q.eq("messageId", message._id))
      .take(n)
  );
  if (!attachmentsDone) return false;
  for (const attachment of message.emailMetadata?.attachments ?? []) {
    if (attachment.storageId) {
      await deleteStoredFile(ctx, attachment.storageId, budget);
    }
  }
  return budget.left > 0;
};

const cleanupNotificationEvent: ChildCleanup<"notificationEvents"> = async (ctx, event, budget) =>
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("notificationDeliveries")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .take(n)
  )) &&
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("notificationDedupeKeys")
      .withIndex("by_event", (q) => q.eq("eventId", event._id))
      .take(n)
  ));

// The deliveries of a webhook event carrying a contact's data (#34)
const cleanupWebhookEvent: ChildCleanup<"webhookEvents"> = async (ctx, event, budget) =>
  await drain(ctx, budget, (n) =>
    ctx.db
      .query("webhookDeliveries")
      .withIndex("by_event_id", (q) => q.eq("eventId", event._id))
      .take(n)
  );

const cleanupConversation: ChildCleanup<"conversations"> = async (ctx, conversation, budget) => {
  const byConversation = { conversationId: conversation._id };
  return (
    (await drain(
      ctx,
      budget,
      (n) =>
        ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) =>
            q.eq("conversationId", byConversation.conversationId)
          )
          .take(n),
      (message) => cleanupMessage(ctx, message, budget)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("messageTranslations")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("aiResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("visitorLeads")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("conversationNotes")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("conversationTags")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("emailThreads")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("csatResponses")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("suggestionFeedback")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
        .take(n)
    )) &&
    (await drain(
      ctx,
      budget,
      (n) =>
        ctx.db
          .query("notificationEvents")
          .withIndex("by_conversation", (q) => q.eq("conversationId", conversation._id))
          .take(n),
      (event) => cleanupNotificationEvent(ctx, event, budget)
    ))
  );
};

const cleanupTicket: ChildCleanup<"tickets"> = async (ctx, ticket, budget) =>
  (await deleteAttachments(ctx, budget, (n) =>
    ctx.db
      .query("supportAttachments")
      .withIndex("by_ticket", (q) => q.eq("ticketId", ticket._id))
      .take(n)
  )) &&
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("ticketComments")
      .withIndex("by_ticket", (q) => q.eq("ticketId", ticket._id))
      .take(n)
  ));

const cleanupSeriesProgress: ChildCleanup<"seriesProgress"> = async (ctx, progress, budget) =>
  await drain(ctx, budget, (n) =>
    ctx.db
      .query("seriesProgressHistory")
      .withIndex("by_progress", (q) => q.eq("progressId", progress._id))
      .take(n)
  );

/** Everything that belongs to one visitor. Also used, visitor by visitor, for a workspace. */
function visitorSteps(visitorId: Id<"visitors">): Step[] {
  return [
    // Leads left with the visitor agent (#252), before their conversations
    step("visitorLeads", (ctx, n) =>
      ctx.db
        .query("visitorLeads")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step(
      "conversations",
      (ctx, n) =>
        ctx.db
          .query("conversations")
          .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
          .take(n),
      cleanupConversation
    ),
    step(
      "tickets",
      (ctx, n) =>
        ctx.db
          .query("tickets")
          .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
          .take(n),
      cleanupTicket
    ),
    step(
      "notificationEvents",
      (ctx, n) =>
        ctx.db
          .query("notificationEvents")
          .withIndex("by_actor_visitor", (q) => q.eq("actorVisitorId", visitorId))
          .take(n),
      cleanupNotificationEvent
    ),
    step("notificationDeliveries", (ctx, n) =>
      ctx.db
        .query("notificationDeliveries")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("notificationDedupeKeys", (ctx, n) =>
      ctx.db
        .query("notificationDedupeKeys")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("events", (ctx, n) =>
      ctx.db
        .query("events")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    // Webhook events with the contact's data; contact.deleted carries only ids and stays
    step(
      "webhookEvents",
      (ctx, n) =>
        ctx.db
          .query("webhookEvents")
          .withIndex("by_contact_id", (q) => q.eq("contactId", visitorId))
          .take(n),
      cleanupWebhookEvent,
      WEBHOOK_EVENT_COST
    ),
    step("widgetSessions", (ctx, n) =>
      ctx.db
        .query("widgetSessions")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("visitorPushTokens", (ctx, n) =>
      ctx.db
        .query("visitorPushTokens")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("surveyResponses", (ctx, n) =>
      ctx.db
        .query("surveyResponses")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("surveyImpressions", (ctx, n) =>
      ctx.db
        .query("surveyImpressions")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("carouselImpressions", (ctx, n) =>
      ctx.db
        .query("carouselImpressions")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("outboundMessageImpressions", (ctx, n) =>
      ctx.db
        .query("outboundMessageImpressions")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("emailCampaignRecipients", (ctx, n) =>
      ctx.db
        .query("emailCampaignRecipients")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("pushCampaignRecipients", (ctx, n) =>
      ctx.db
        .query("pushCampaignRecipients")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step(
      "seriesProgress",
      (ctx, n) =>
        ctx.db
          .query("seriesProgress")
          .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
          .take(n),
      cleanupSeriesProgress
    ),
    step("tourProgressDiagnostics", (ctx, n) =>
      ctx.db
        .query("tourProgressDiagnostics")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("tourProgress", (ctx, n) =>
      ctx.db
        .query("tourProgress")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("checklistProgress", (ctx, n) =>
      ctx.db
        .query("checklistProgress")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("articleFeedback", (ctx, n) =>
      ctx.db
        .query("articleFeedback")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
    step("articleViewMarks", (ctx, n) =>
      ctx.db
        .query("articleViewMarks")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(n)
    ),
  ];
}

/** Run steps in order from `fromStep`. Returns the step to resume from, or null when done. */
async function runSteps(
  ctx: Ctx,
  steps: Step[],
  fromStep: number,
  budget: Budget
): Promise<number | null> {
  for (let index = fromStep; index < steps.length; index += 1) {
    const current = steps[index];
    const cost = current.cost ?? 1;
    for (;;) {
      const count = Math.min(PAGE_SIZE, Math.floor(budget.left / cost));
      if (count <= 0) {
        return index;
      }
      const docs = await current.take(ctx, count);
      if (docs.length === 0) {
        break;
      }
      let kept = 0;
      for (const doc of docs) {
        const result = current.cleanup ? await current.cleanup(ctx, doc, budget) : true;
        if (result === false) {
          return index;
        }
        if (result === "kept") {
          kept += 1;
          continue;
        }
        if (budget.left <= 0) {
          return index;
        }
        await ctx.db.delete(doc._id);
        budget.left -= cost;
        budget.deleted += 1;
      }
      // A kept document must not match the step's query any more, or the step never ends
      if (kept === docs.length) {
        break;
      }
    }
  }
  return null;
}

// ── Workspace scope ──────────────────────────────────────────────────

/** A member's account goes with the workspace unless the member belongs to another one. */
async function cleanupMember(
  ctx: Ctx,
  member: Doc<"workspaceMembers">,
  budget: Budget
): Promise<boolean> {
  const { userId, workspaceId } = member;
  const perWorkspaceDone =
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("recentContentAccess")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", userId).eq("workspaceId", workspaceId)
        )
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("notificationPreferences")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", userId).eq("workspaceId", workspaceId)
        )
        .take(n)
    ));
  if (!perWorkspaceDone) return false;

  const otherMembership = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .filter((q) => q.neq(q.field("workspaceId"), workspaceId))
    .first();
  const user = await ctx.db.get(userId);
  if (!user) return true;
  const isKirakoTarget = readKirakoWorkspaceIdEnv() === String(workspaceId);
  if (otherMembership) {
    if (user.workspaceId === workspaceId) {
      await ctx.db.patch(userId, { workspaceId: otherMembership.workspaceId });
    }
    if (!isKirakoTarget && isKirakoContactSyncConfigured()) {
      await ctx.scheduler.runAfter(0, internal.kirakoContactSync.syncUser, { userId });
    }
    return true;
  }
  if (!(await deleteUserData(ctx, user, budget)) || budget.left <= 0) {
    return false;
  }
  await ctx.db.delete(userId);
  budget.left -= 1;
  budget.deleted += 1;
  if (!isKirakoTarget && isKirakoContactSyncConfigured()) {
    await ctx.scheduler.runAfter(0, internal.kirakoContactSync.removeUser, { userId });
  }
  return true;
}

/** Refresh tokens and sign-in verifiers of a session, before the session itself. */
const cleanupAuthSession: ChildCleanup<"authSessions"> = async (ctx, session, budget) =>
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("authRefreshTokens")
      .withIndex("sessionId", (q) => q.eq("sessionId", session._id))
      .take(n)
  )) &&
  // Short-lived sign-in verifiers have no index on their session: the table stays small
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("authVerifiers")
      .filter((q) => q.eq(q.field("sessionId"), session._id))
      .take(n)
  ));

/**
 * Pending e-mail codes and failed sign-in counters of a sign-in method. Convex Auth counts
 * failed e-mail codes by address (the account id of the e-mail provider) and failed secrets
 * by account document.
 */
const cleanupAuthAccount: ChildCleanup<"authAccounts"> = async (ctx, account, budget) =>
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("authVerificationCodes")
      .withIndex("accountId", (q) => q.eq("accountId", account._id))
      .take(n)
  )) &&
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", account._id))
      .take(n)
  )) &&
  (await drain(ctx, budget, (n) =>
    ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", account.providerAccountId))
      .take(n)
  ));

/**
 * Apple refresh token of a deleted account: answel's access is revoked at Apple before the
 * token goes (#442, App Review guideline 5.1.1(v)).
 */
const revokeAppleSignInToken: ChildCleanup<"appleSignInTokens"> = async (ctx, token) => {
  await ctx.scheduler.runAfter(0, internal.accountDeletion.revokeAppleSignIn, {
    refreshToken: token.refreshToken,
  });
  return true;
};

/** Sign-in data, push tokens and preferences of an account, before the account itself. */
async function deleteUserData(ctx: Ctx, user: Doc<"users">, budget: Budget): Promise<boolean> {
  const userId = user._id;
  const childrenDone =
    (await drain(
      ctx,
      budget,
      (n) =>
        ctx.db
          .query("authSessions")
          .withIndex("userId", (q) => q.eq("userId", userId))
          .take(n),
      (session) => cleanupAuthSession(ctx, session, budget)
    )) &&
    (await drain(
      ctx,
      budget,
      (n) =>
        ctx.db
          .query("authAccounts")
          .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
          .take(n),
      (account) => cleanupAuthAccount(ctx, account, budget)
    )) &&
    (await drain(
      ctx,
      budget,
      (n) =>
        ctx.db
          .query("appleSignInTokens")
          .withIndex("by_user", (q) => q.eq("userId", userId))
          .take(n),
      (token) => revokeAppleSignInToken(ctx, token, budget)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("notificationPreferences")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n)
    )) &&
    (await drain(ctx, budget, (n) =>
      ctx.db
        .query("pushCampaignRecipients")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n)
    ));
  return childrenDone && budget.left > 0;
}

function byWorkspace<T extends TableNames>(
  name: T,
  take: (ctx: Ctx, count: number) => Promise<Array<Doc<T>>>,
  cleanup?: Cleanup<T>,
  cost?: number
): Step {
  return step(name, take, cleanup, cost);
}

function workspaceSteps(workspaceId: Id<"workspaces">): Step[] {
  const ws = workspaceId;
  return [
    // Access first: nobody can open the workspace while its data is being deleted
    byWorkspace("apiKeys", (ctx, n) =>
      ctx.db
        .query("apiKeys")
        .withIndex("by_workspace_revoked", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    // OAuth tokens and codes of the MCP server (#270); the authorizations are apiKeys rows
    byWorkspace("oauthTokens", (ctx, n) =>
      ctx.db
        .query("oauthTokens")
        .withIndex("by_workspace_id", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("oauthAuthorizationCodes", (ctx, n) =>
      ctx.db
        .query("oauthAuthorizationCodes")
        .withIndex("by_workspace_id", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("apiIdempotencyKeys", (ctx, n) =>
      ctx.db
        .query("apiIdempotencyKeys")
        .withIndex("by_workspace_and_key_id_and_key", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("analyticsDispatches", (ctx, n) =>
      ctx.db
        .query("analyticsDispatches")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("apiRateLimits", (ctx, n) =>
      ctx.db
        .query("apiRateLimits")
        .withIndex("by_workspace_and_bucket_and_window_start_and_shard", (q) =>
          q.eq("workspaceId", ws)
        )
        .take(n)
    ),
    // Webhooks (#34): endpoints first, so that nothing more is delivered
    byWorkspace("webhookEndpoints", (ctx, n) =>
      ctx.db
        .query("webhookEndpoints")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("webhookDeliveries", (ctx, n) =>
      ctx.db
        .query("webhookDeliveries")
        .withIndex("by_workspace_id_and_created_at", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "webhookEvents",
      (ctx, n) =>
        ctx.db
          .query("webhookEvents")
          .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", ws))
          .take(n),
      undefined,
      WEBHOOK_EVENT_COST
    ),
    byWorkspace("workspaceInvitations", (ctx, n) =>
      ctx.db
        .query("workspaceInvitations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "workspaceMembers",
      (ctx, n) =>
        ctx.db
          .query("workspaceMembers")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      cleanupMember
    ),
    // Accounts that still point at the workspace without a membership (older records)
    byWorkspace(
      "users",
      (ctx, n) =>
        ctx.db
          .query("users")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, user, budget) => {
        const membership = await ctx.db
          .query("workspaceMembers")
          .withIndex("by_user", (q) => q.eq("userId", user._id))
          .first();
        if (membership) {
          await ctx.db.patch(user._id, { workspaceId: membership.workspaceId });
          return "kept";
        }
        return await deleteUserData(ctx, user, budget);
      }
    ),
    byWorkspace("widgetSessions", (ctx, n) =>
      ctx.db
        .query("widgetSessions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "visitors",
      (ctx, n) =>
        ctx.db
          .query("visitors")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, visitor, budget) =>
        (await runSteps(ctx, visitorSteps(visitor._id), 0, budget)) === null
    ),
    byWorkspace(
      "conversations",
      (ctx, n) =>
        ctx.db
          .query("conversations")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      cleanupConversation
    ),
    byWorkspace(
      "tickets",
      (ctx, n) =>
        ctx.db
          .query("tickets")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      cleanupTicket
    ),
    byWorkspace(
      "supportAttachments",
      (ctx, n) =>
        ctx.db
          .query("supportAttachments")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, attachment, budget) => {
        await deleteStoredFile(ctx, attachment.storageId, budget);
        return budget.left > 0;
      }
    ),
    byWorkspace("events", (ctx, n) =>
      ctx.db
        .query("events")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("visitorPushTokens", (ctx, n) =>
      ctx.db
        .query("visitorPushTokens")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("workspacePushCredentials", (ctx, n) =>
      ctx.db
        .query("workspacePushCredentials")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("surveyResponses", (ctx, n) =>
      ctx.db
        .query("surveyResponses")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("csatResponses", (ctx, n) =>
      ctx.db
        .query("csatResponses")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "notificationEvents",
      (ctx, n) =>
        ctx.db
          .query("notificationEvents")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      cleanupNotificationEvent
    ),
    byWorkspace("notificationDeliveries", (ctx, n) =>
      ctx.db
        .query("notificationDeliveries")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("notificationDedupeKeys", (ctx, n) =>
      ctx.db
        .query("notificationDedupeKeys")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailThreads", (ctx, n) =>
      ctx.db
        .query("emailThreads")
        .withIndex("by_subject_sender", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    // Content and settings
    byWorkspace(
      "carousels",
      (ctx, n) =>
        ctx.db
          .query("carousels")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, carousel, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("carouselImpressions")
            .withIndex("by_carousel", (q) => q.eq("carouselId", carousel._id))
            .take(n)
        )
    ),
    byWorkspace(
      "emailCampaigns",
      (ctx, n) =>
        ctx.db
          .query("emailCampaigns")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, campaign, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("emailCampaignRecipients")
            .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
            .take(n)
        )
    ),
    byWorkspace("emailTemplates", (ctx, n) =>
      ctx.db
        .query("emailTemplates")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("helpCenterCustomDomains", (ctx, n) =>
      ctx.db
        .query("helpCenterCustomDomains")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailSendingDomains", (ctx, n) =>
      ctx.db
        .query("emailSendingDomains")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailSenders", (ctx, n) =>
      ctx.db
        .query("emailSenders")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailSuppressions", (ctx, n) =>
      ctx.db
        .query("emailSuppressions")
        .withIndex("by_workspace_email", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailContactTokens", (ctx, n) =>
      ctx.db
        .query("emailContactTokens")
        .withIndex("by_workspace_email", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailSendUsage", (ctx, n) =>
      ctx.db
        .query("emailSendUsage")
        .withIndex("by_workspace_month", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailUsagePeriods", (ctx, n) =>
      ctx.db
        .query("emailUsagePeriods")
        .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "pushCampaigns",
      (ctx, n) =>
        ctx.db
          .query("pushCampaigns")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, campaign, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("pushCampaignRecipients")
            .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
            .take(n)
        )
    ),
    byWorkspace(
      "series",
      (ctx, n) =>
        ctx.db
          .query("series")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, series, budget) =>
        (await drain(
          ctx,
          budget,
          (n) =>
            ctx.db
              .query("seriesProgress")
              .withIndex("by_series", (q) => q.eq("seriesId", series._id))
              .take(n),
          (progress) => cleanupSeriesProgress(ctx, progress, budget)
        )) &&
        (await drain(ctx, budget, (n) =>
          ctx.db
            .query("seriesBlockTelemetry")
            .withIndex("by_series", (q) => q.eq("seriesId", series._id))
            .take(n)
        )) &&
        (await drain(ctx, budget, (n) =>
          ctx.db
            .query("seriesConnections")
            .withIndex("by_series", (q) => q.eq("seriesId", series._id))
            .take(n)
        )) &&
        (await drain(ctx, budget, (n) =>
          ctx.db
            .query("seriesBlocks")
            .withIndex("by_series", (q) => q.eq("seriesId", series._id))
            .take(n)
        ))
    ),
    byWorkspace(
      "surveys",
      (ctx, n) =>
        ctx.db
          .query("surveys")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, survey, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("surveyImpressions")
            .withIndex("by_survey", (q) => q.eq("surveyId", survey._id))
            .take(n)
        )
    ),
    byWorkspace(
      "tours",
      (ctx, n) =>
        ctx.db
          .query("tours")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, tour, budget) =>
        (await drain(ctx, budget, (n) =>
          ctx.db
            .query("tourProgressDiagnostics")
            .withIndex("by_tour", (q) => q.eq("tourId", tour._id))
            .take(n)
        )) &&
        (await drain(ctx, budget, (n) =>
          ctx.db
            .query("tourProgress")
            .withIndex("by_tour", (q) => q.eq("tourId", tour._id))
            .take(n)
        )) &&
        (await drain(ctx, budget, (n) =>
          ctx.db
            .query("authoringSessions")
            .withIndex("by_tour", (q) => q.eq("tourId", tour._id))
            .take(n)
        ))
    ),
    byWorkspace("tourSteps", (ctx, n) =>
      ctx.db
        .query("tourSteps")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("tooltips", (ctx, n) =>
      ctx.db
        .query("tooltips")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("tooltipAuthoringSessions", (ctx, n) =>
      ctx.db
        .query("tooltipAuthoringSessions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("segments", (ctx, n) =>
      ctx.db
        .query("segments")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "outboundMessages",
      (ctx, n) =>
        ctx.db
          .query("outboundMessages")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, message, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("outboundMessageImpressions")
            .withIndex("by_message", (q) => q.eq("messageId", message._id))
            .take(n)
        )
    ),
    byWorkspace(
      "checklists",
      (ctx, n) =>
        ctx.db
          .query("checklists")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, checklist, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("checklistProgress")
            .withIndex("by_checklist", (q) => q.eq("checklistId", checklist._id))
            .take(n)
        )
    ),
    byWorkspace("contentFolders", (ctx, n) =>
      ctx.db
        .query("contentFolders")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("internalArticles", (ctx, n) =>
      ctx.db
        .query("internalArticles")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "articleAssets",
      (ctx, n) =>
        ctx.db
          .query("articleAssets")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, asset, budget) => {
        await deleteStoredFile(ctx, asset.storageId, budget);
        return budget.left > 0;
      }
    ),
    byWorkspace("articleTranslations", (ctx, n) =>
      ctx.db
        .query("articleTranslations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "articles",
      (ctx, n) =>
        ctx.db
          .query("articles")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, article, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("articleFeedback")
            .withIndex("by_article", (q) => q.eq("articleId", article._id))
            .take(n)
        )
    ),
    byWorkspace("articleDailyStats", (ctx, n) =>
      ctx.db
        .query("articleDailyStats")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("articleStatsTotals", (ctx, n) =>
      ctx.db
        .query("articleStatsTotals")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("articleViewMarks", (ctx, n) =>
      ctx.db
        .query("articleViewMarks")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("helpCenterSearchDaily", (ctx, n) =>
      ctx.db
        .query("helpCenterSearchDaily")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("collections", (ctx, n) =>
      ctx.db
        .query("collections")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("helpCenterImportSources", (ctx, n) =>
      ctx.db
        .query("helpCenterImportSources")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("helpCenterImportArchives", (ctx, n) =>
      ctx.db
        .query("helpCenterImportArchives")
        .withIndex("by_workspace_deleted_at", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("snippets", (ctx, n) =>
      ctx.db
        .query("snippets")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("workspaceNotificationDefaults", (ctx, n) =>
      ctx.db
        .query("workspaceNotificationDefaults")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("aiAgentSettings", (ctx, n) =>
      ctx.db
        .query("aiAgentSettings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("contentEmbeddings", (ctx, n) =>
      ctx.db
        .query("contentEmbeddings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("suggestionFeedback", (ctx, n) =>
      ctx.db
        .query("suggestionFeedback")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    // Leads whose visitor is already gone (#252): the visitor steps took the others
    byWorkspace("visitorLeads", (ctx, n) =>
      ctx.db
        .query("visitorLeads")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("visitorAgentSettings", (ctx, n) =>
      ctx.db
        .query("visitorAgentSettings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("websitePageChunks", (ctx, n) =>
      ctx.db
        .query("websitePageChunks")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("websitePages", (ctx, n) =>
      ctx.db
        .query("websitePages")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("websiteSources", (ctx, n) =>
      ctx.db
        .query("websiteSources")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("aiUsagePeriods", (ctx, n) =>
      ctx.db
        .query("aiUsagePeriods")
        .withIndex("by_workspace_and_period_start", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "messengerSettings",
      (ctx, n) =>
        ctx.db
          .query("messengerSettings")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, settings, budget) => {
        if (settings.logoStorageId) {
          await deleteStoredFile(ctx, settings.logoStorageId, budget);
        }
        return budget.left > 0;
      }
    ),
    byWorkspace("reportSnapshots", (ctx, n) =>
      ctx.db
        .query("reportSnapshots")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("auditLogs", (ctx, n) =>
      ctx.db
        .query("auditLogs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("auditLogWriteFailures", (ctx, n) =>
      ctx.db
        .query("auditLogWriteFailures")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    // Platform admin actions on the workspace (#416): deleted with it, like its own audit log
    byWorkspace("platformAuditLogs", (ctx, n) =>
      ctx.db
        .query("platformAuditLogs")
        .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("auditLogSettings", (ctx, n) =>
      ctx.db
        .query("auditLogSettings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("automationSettings", (ctx, n) =>
      ctx.db
        .query("automationSettings")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("assignmentRules", (ctx, n) =>
      ctx.db
        .query("assignmentRules")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace(
      "tags",
      (ctx, n) =>
        ctx.db
          .query("tags")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
          .take(n),
      async (ctx, tag, budget) =>
        await drain(ctx, budget, (n) =>
          ctx.db
            .query("conversationTags")
            .withIndex("by_tag", (q) => q.eq("tagId", tag._id))
            .take(n)
        )
    ),
    byWorkspace("autoTagRules", (ctx, n) =>
      ctx.db
        .query("autoTagRules")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("commonIssueButtons", (ctx, n) =>
      ctx.db
        .query("commonIssueButtons")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("officeHours", (ctx, n) =>
      ctx.db
        .query("officeHours")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("emailConfigs", (ctx, n) =>
      ctx.db
        .query("emailConfigs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
    byWorkspace("ticketForms", (ctx, n) =>
      ctx.db
        .query("ticketForms")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", ws))
        .take(n)
    ),
  ];
}

// ── Account scope ────────────────────────────────────────────────────

/**
 * What belongs to the account itself once its `users` row and memberships are gone (#36).
 * Sign-in methods first, so that nobody can sign back in to the deleted account.
 * What the member wrote in a workspace (messages, notes, articles, audit log) belongs to that
 * workspace and stays, as when a member is removed from it.
 */
function accountSteps(userId: Id<"users">): Step[] {
  return [
    step(
      "authAccounts",
      (ctx, n) =>
        ctx.db
          .query("authAccounts")
          .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
          .take(n),
      cleanupAuthAccount
    ),
    step(
      "appleSignInTokens",
      (ctx, n) =>
        ctx.db
          .query("appleSignInTokens")
          .withIndex("by_user", (q) => q.eq("userId", userId))
          .take(n),
      revokeAppleSignInToken
    ),
    step(
      "authSessions",
      (ctx, n) =>
        ctx.db
          .query("authSessions")
          .withIndex("userId", (q) => q.eq("userId", userId))
          .take(n),
      cleanupAuthSession
    ),
    step("pushTokens", (ctx, n) =>
      ctx.db
        .query("pushTokens")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n)
    ),
    step("notificationPreferences", (ctx, n) =>
      ctx.db
        .query("notificationPreferences")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n)
    ),
    step("pushCampaignRecipients", (ctx, n) =>
      ctx.db
        .query("pushCampaignRecipients")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(n)
    ),
    step("recentContentAccess", (ctx, n) =>
      ctx.db
        .query("recentContentAccess")
        .withIndex("by_user_workspace", (q) => q.eq("userId", userId))
        .take(n)
    ),
  ];
}

// ── Jobs ─────────────────────────────────────────────────────────────

function jobSteps(job: Doc<"dataDeletionJobs">): Step[] {
  if (job.scope === "visitor") {
    return job.visitorId ? visitorSteps(job.visitorId) : [];
  }
  if (job.scope === "account") {
    return job.userId ? accountSteps(job.userId) : [];
  }
  return job.workspaceId ? workspaceSteps(job.workspaceId) : [];
}

/**
 * Start the deletion of what remains of an account once the caller has deleted its `users`
 * row and its memberships (see `accountDeletion.ts`).
 */
export async function startAccountDataDeletion(
  ctx: Ctx,
  userId: Id<"users">
): Promise<Id<"dataDeletionJobs">> {
  const jobId = await ctx.db.insert("dataDeletionJobs", {
    scope: "account",
    userId,
    reason: "account_request",
    requestedBy: userId,
    requestedAt: Date.now(),
    stepIndex: 0,
    deletedCount: 1,
  });
  await ctx.scheduler.runAfter(0, internal.dataDeletion.runJob, { jobId });
  return jobId;
}

/**
 * Start a deletion. The visitor or the workspace document is deleted right away, so that it
 * disappears from the app and the widget at once; the rest follows in the background.
 */
export async function startDataDeletion(
  ctx: Ctx,
  args: {
    scope: "visitor" | "workspace";
    workspaceId: Id<"workspaces">;
    visitorId?: Id<"visitors">;
    reason: Doc<"dataDeletionJobs">["reason"];
    requestedBy?: Id<"users">;
  }
): Promise<Id<"dataDeletionJobs">> {
  const now = Date.now();
  if (args.scope === "visitor") {
    if (args.visitorId && (await ctx.db.get(args.visitorId))) {
      await ctx.db.delete(args.visitorId);
      await emitContactDeleted(ctx, args.workspaceId, args.visitorId);
    }
  } else {
    const workspace = await ctx.db.get(args.workspaceId);
    if (workspace) {
      if (workspace.logoStorageId) {
        try {
          await ctx.storage.delete(workspace.logoStorageId);
        } catch {
          // Already removed
        }
      }
      await ctx.db.delete(args.workspaceId);
    }
    const subscription = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    if (subscription?.stripeSubscriptionId && subscription.status !== "canceled") {
      await ctx.scheduler.runAfter(
        0,
        internal.billing.stripe.cancelSubscriptionOfDeletedWorkspace,
        { stripeSubscriptionId: subscription.stripeSubscriptionId }
      );
    }
    // The help center's custom domain stops being served at once; its Cloudflare custom
    // hostname is deleted in the background (#190)
    const customDomains = await ctx.db
      .query("helpCenterCustomDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .take(10);
    for (const domain of customDomains) {
      if (domain.cloudflareId) {
        await ctx.scheduler.runAfter(
          0,
          internal.helpCenterDomains.deleteHostnameOfDeletedWorkspace,
          { cloudflareId: domain.cloudflareId }
        );
      }
      await ctx.db.delete(domain._id);
    }
  }
  const jobId = await ctx.db.insert("dataDeletionJobs", {
    scope: args.scope,
    workspaceId: args.workspaceId,
    visitorId: args.visitorId,
    reason: args.reason,
    requestedBy: args.requestedBy,
    requestedAt: now,
    stepIndex: 0,
    deletedCount: 1,
  });
  await ctx.scheduler.runAfter(0, internal.dataDeletion.runJob, { jobId });
  return jobId;
}

export const runJob = internalMutation({
  args: { jobId: v.id("dataDeletionJobs") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get(args.jobId);
    if (!job || job.completedAt !== undefined) {
      return null;
    }
    const budget: Budget = { left: WRITE_BUDGET, deleted: 0 };
    const resumeAt = await runSteps(ctx, jobSteps(job), job.stepIndex, budget);
    const deletedCount = job.deletedCount + budget.deleted;
    if (resumeAt === null) {
      await ctx.db.patch(job._id, { deletedCount, completedAt: Date.now() });
      console.info(
        `[dataDeletion] ${job.scope} deletion ${job._id} done: ${deletedCount} documents and files`
      );
      return null;
    }
    await ctx.db.patch(job._id, { stepIndex: resumeAt, deletedCount });
    await ctx.scheduler.runAfter(0, internal.dataDeletion.runJob, { jobId: job._id });
    return null;
  },
});
