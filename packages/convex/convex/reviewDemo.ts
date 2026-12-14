import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { createAccount, modifyAccountCredentials, retrieveAccount } from "@convex-dev/auth/server";
import { Scrypt } from "lucia";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { TRIAL_DURATION_MS } from "./billing/access";
import { formatReadableVisitorId } from "./visitorReadableId";
import { createError } from "./utils/errors";

/**
 * Demo account for the App Store and Google Play reviews (#36).
 *
 * answel has no password (#176): reviewers cannot receive the e-mailed code. They sign in
 * with one fixed address and a long access code instead, through a credentials provider that
 * only accepts that address, and only while its account belongs to a single workspace.
 * Both values live in the Convex environment (`REVIEW_DEMO_EMAIL`, `REVIEW_DEMO_CODE`);
 * without them, the provider refuses everything. `setup` creates or refreshes the account and
 * its demo workspace. See docs/mobile-store-listings.md.
 */

export const REVIEW_DEMO_PROVIDER_ID = "review-demo";
// The code is the only secret: long enough that the 10 attempts per hour Convex Auth allows
// per account cannot guess it
export const REVIEW_DEMO_CODE_MIN_LENGTH = 16;
const DEMO_WORKSPACE_NAME = "answel demo";
const DEMO_USER_NAME = "App Review";

export type ReviewDemoConfig = { email: string; code: string };

/** The demo address and code, or null when the demo sign-in is not configured. */
export function readReviewDemoConfig(env: Record<string, string | undefined> = process.env) {
  const email = env.REVIEW_DEMO_EMAIL?.trim().toLowerCase();
  const code = env.REVIEW_DEMO_CODE?.trim();
  if (!email || !email.includes("@") || !code || code.length < REVIEW_DEMO_CODE_MIN_LENGTH) {
    return null;
  }
  return { email, code } satisfies ReviewDemoConfig;
}

/** True when an address is the configured demo address: it may not join other workspaces. */
export function isReviewDemoEmail(email: string | undefined | null): boolean {
  const config = readReviewDemoConfig();
  return !!config && !!email && email.trim().toLowerCase() === config.email;
}

/** Scrypt, the hashing Convex Auth's Password provider uses, from oslo (already a dependency). */
export const reviewDemoCrypto = {
  hashSecret: async (secret: string) => await new Scrypt().hash(secret),
  verifySecret: async (secret: string, hash: string) => await new Scrypt().verify(hash, secret),
};

const MEMBERSHIP_COUNT_REF = makeFunctionReference<"query", { userId: Id<"users"> }, number>(
  "reviewDemo:membershipCount"
);

type AuthorizeCtx = Parameters<typeof retrieveAccount>[0];

/** `authorize` of the review provider (authConvex.ts). */
export async function authorizeReviewDemo(
  params: Partial<Record<string, unknown>>,
  ctx: AuthorizeCtx
): Promise<{ userId: Id<"users"> }> {
  const config = readReviewDemoConfig();
  const email = typeof params.email === "string" ? params.email.trim().toLowerCase() : "";
  const code = typeof params.code === "string" ? params.code.trim() : "";
  if (!config || email !== config.email || !code) {
    throw createError("INVALID_INPUT", "Invalid email or access code");
  }
  let userId: Id<"users">;
  try {
    // Checks the code against its hash and counts failed attempts (10 per hour)
    const { user } = await retrieveAccount(ctx, {
      provider: REVIEW_DEMO_PROVIDER_ID,
      account: { id: email, secret: code },
    });
    userId = user._id as Id<"users">;
  } catch {
    throw createError("INVALID_INPUT", "Invalid email or access code");
  }
  const memberships = await ctx.runQuery(MEMBERSHIP_COUNT_REF, { userId });
  if (memberships !== 1) {
    throw createError(
      "PERMISSION_DENIED",
      "The demo account must belong to its demo workspace only"
    );
  }
  return { userId };
}

export const membershipCount = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .take(2);
    return memberships.length;
  },
});

const USER_BY_EMAIL_REF = makeFunctionReference<"query", { email: string }, Id<"users"> | null>(
  "reviewDemo:userIdByEmail"
);

export const userIdByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
    return user?._id ?? null;
  },
});

const PREPARE_WORKSPACE_REF = makeFunctionReference<
  "mutation",
  { userId: Id<"users"> },
  { workspaceId: Id<"workspaces">; seeded: boolean }
>("reviewDemo:prepareWorkspace");

/**
 * Create or refresh the demo account, run on production before each store submission:
 * `npx convex run --prod reviewDemo:setup`. Sets the access code to `REVIEW_DEMO_CODE`,
 * renames the workspace, restarts its trial and adds sample conversations if it has none.
 */
export const setup = internalAction({
  args: {},
  handler: async (ctx): Promise<{ workspaceId: Id<"workspaces">; seeded: boolean }> => {
    const config = readReviewDemoConfig();
    if (!config) {
      throw createError(
        "CONFLICT",
        `Set REVIEW_DEMO_EMAIL and REVIEW_DEMO_CODE (${REVIEW_DEMO_CODE_MIN_LENGTH} characters or more) first`
      );
    }
    let userId: Id<"users"> | null = null;
    try {
      const { user } = await retrieveAccount(ctx, {
        provider: REVIEW_DEMO_PROVIDER_ID,
        account: { id: config.email },
      });
      userId = user._id as Id<"users">;
    } catch {
      userId = null;
    }
    if (userId) {
      await modifyAccountCredentials(ctx, {
        provider: REVIEW_DEMO_PROVIDER_ID,
        account: { id: config.email, secret: config.code },
      });
    } else {
      // The sign-up callback would link the demo code to an existing account with this address
      if (await ctx.runQuery(USER_BY_EMAIL_REF, { email: config.email })) {
        throw createError(
          "CONFLICT",
          "REVIEW_DEMO_EMAIL already belongs to an answel account: choose an unused address"
        );
      }
      // No demo account yet: the sign-up callback creates the user, its workspace and its trial
      const { user } = await createAccount(ctx, {
        provider: REVIEW_DEMO_PROVIDER_ID,
        account: { id: config.email, secret: config.code },
        profile: {
          email: config.email,
          name: DEMO_USER_NAME,
          workspaceName: DEMO_WORKSPACE_NAME,
        } as never,
      });
      userId = user._id as Id<"users">;
    }
    return await ctx.runMutation(PREPARE_WORKSPACE_REF, { userId });
  },
});

const SAMPLE_CONVERSATIONS: Array<{
  visitor: { name: string; email: string; city: string; country: string; countryCode: string };
  status: "open" | "closed";
  messages: Array<{ from: "visitor" | "agent"; content: string }>;
}> = [
  {
    visitor: {
      name: "Sample visitor (Lisbon)",
      email: "visitor.one@example.com",
      city: "Lisbon",
      country: "Portugal",
      countryCode: "PT",
    },
    status: "open",
    messages: [
      { from: "visitor", content: "Hi! Does the API support webhooks for new conversations?" },
      {
        from: "agent",
        content:
          "Yes: conversation.created is sent as soon as a visitor writes. Want the docs link?",
      },
      { from: "visitor", content: "Please, and is there a retry policy?" },
    ],
  },
  {
    visitor: {
      name: "Sample visitor (Berlin)",
      email: "visitor.two@example.com",
      city: "Berlin",
      country: "Germany",
      countryCode: "DE",
    },
    status: "open",
    messages: [{ from: "visitor", content: "I can't find where to change my billing email." }],
  },
  {
    visitor: {
      name: "Sample visitor (Montreal)",
      email: "visitor.three@example.com",
      city: "Montreal",
      country: "Canada",
      countryCode: "CA",
    },
    status: "closed",
    messages: [
      { from: "visitor", content: "Thanks, the widget works on my site now." },
      { from: "agent", content: "Great to hear. Reach out anytime." },
    ],
  },
];

export const prepareWorkspace = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .take(2);
    if (memberships.length !== 1) {
      throw createError(
        "CONFLICT",
        "The demo account must belong to exactly one workspace: remove its other memberships"
      );
    }
    const workspaceId = memberships[0].workspaceId;
    const now = Date.now();
    await ctx.db.patch(workspaceId, { name: DEMO_WORKSPACE_NAME });

    // A full trial from today, so the review never meets a read-only workspace
    const subscription = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    if (subscription) {
      if (subscription.stripeSubscriptionId) {
        throw createError(
          "CONFLICT",
          "The demo workspace has a Stripe subscription: leave it alone"
        );
      }
      await ctx.db.patch(subscription._id, {
        status: "trialing",
        trialStartedAt: now,
        trialEndsAt: now + TRIAL_DURATION_MS,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("workspaceSubscriptions", {
        workspaceId,
        status: "trialing",
        trialStartedAt: now,
        trialEndsAt: now + TRIAL_DURATION_MS,
        createdAt: now,
        updatedAt: now,
      });
    }

    const existing = await ctx.db
      .query("conversations")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .first();
    if (existing) {
      return { workspaceId, seeded: false };
    }
    for (const [index, sample] of SAMPLE_CONVERSATIONS.entries()) {
      const createdAt = now - (SAMPLE_CONVERSATIONS.length - index) * 60 * 60 * 1000;
      const visitorId = await ctx.db.insert("visitors", {
        sessionId: `review-demo-${index}-${now}`,
        workspaceId,
        name: sample.visitor.name,
        email: sample.visitor.email,
        location: {
          city: sample.visitor.city,
          country: sample.visitor.country,
          countryCode: sample.visitor.countryCode,
        },
        firstSeenAt: createdAt,
        lastSeenAt: createdAt,
        createdAt,
      });
      await ctx.db.patch(visitorId, { readableId: formatReadableVisitorId(visitorId) });
      const lastMessageAt = createdAt + (sample.messages.length - 1) * 60_000;
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId,
        status: sample.status,
        createdAt,
        updatedAt: lastMessageAt,
        lastMessageAt,
        unreadByAgent: sample.status === "open" ? 1 : 0,
      });
      for (const [position, message] of sample.messages.entries()) {
        await ctx.db.insert("messages", {
          conversationId,
          workspaceId,
          senderId: message.from === "visitor" ? visitorId : args.userId,
          senderType: message.from === "visitor" ? "visitor" : "agent",
          content: message.content,
          createdAt: createdAt + position * 60_000,
        });
      }
    }
    return { workspaceId, seeded: true };
  },
});
