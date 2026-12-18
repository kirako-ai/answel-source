import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { prepareAudience } from "../convex/audienceRules";
import {
  KIRAKO_CONTACTS_WORKSPACE_ENV,
  formatSignedUpAt,
  pickPrimaryWorkspaceCandidate,
  resolveSyncedPlan,
  type PrimaryWorkspaceCandidate,
} from "../convex/lib/kirakoContactSync";
import { DAY_MS, TRIAL_DURATION_MS } from "../convex/billing/access";
import { startDataDeletion } from "../convex/dataDeletion";

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let kirakoWorkspaceId: Id<"workspaces">;

const SAVED_ENV: Record<string, string | undefined> = {};
const TRACKED_ENV_KEYS = [
  KIRAKO_CONTACTS_WORKSPACE_ENV,
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_ID_FOUNDER_MONTHLY",
  "STRIPE_PRICE_ID_FOUNDER_YEARLY",
  "PLATFORM_ADMIN_EMAILS",
  "REVIEW_DEMO_EMAIL",
  "REVIEW_DEMO_CODE",
];

function setEnv(key: string, value: string | undefined) {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}

function signIn(userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|session`, tokenIdentifier: `test|${userId}` });
}

async function seedWorkspace(
  name: string,
  options: {
    subscriptionStatus?: Doc<"workspaceSubscriptions">["status"] | null;
    founderPricing?: boolean;
    stripePriceId?: string;
    stripeSubscriptionId?: string;
    trialEndsAt?: number;
  } = {}
): Promise<Id<"workspaces">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name,
      createdAt: now,
    });
    if (options.subscriptionStatus !== null) {
      const status = options.subscriptionStatus ?? "trialing";
      await ctx.db.insert("workspaceSubscriptions", {
        workspaceId,
        status,
        trialStartedAt: now,
        trialEndsAt: options.trialEndsAt ?? now + TRIAL_DURATION_MS,
        ...(options.founderPricing !== undefined ? { founderPricing: options.founderPricing } : {}),
        ...(options.stripePriceId ? { stripePriceId: options.stripePriceId } : {}),
        ...(options.stripeSubscriptionId
          ? { stripeSubscriptionId: options.stripeSubscriptionId }
          : {}),
        createdAt: now,
        updatedAt: now,
      });
    }
    return workspaceId;
  });
}

async function seedUser(options: {
  email?: string;
  name?: string;
  workspaceId?: Id<"workspaces">;
  role?: "owner" | "admin" | "agent" | "viewer";
  verified?: boolean;
  isAnonymous?: boolean;
  createdAt?: number;
}): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const createdAt = options.createdAt ?? Date.now();
    const memberRole = options.role ?? "owner";
    const userId = await ctx.db.insert("users", {
      ...(options.email !== undefined ? { email: options.email } : {}),
      ...(options.name !== undefined ? { name: options.name } : {}),
      ...(options.workspaceId
        ? {
            workspaceId: options.workspaceId,
            role: memberRole === "owner" || memberRole === "admin" ? "admin" : "agent",
          }
        : {}),
      ...(options.verified !== false ? { emailVerificationTime: createdAt } : {}),
      ...(options.isAnonymous ? { isAnonymous: true } : {}),
      createdAt,
    });
    if (options.workspaceId) {
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId: options.workspaceId,
        role: memberRole,
        createdAt,
      });
    }
    return userId;
  });
}

async function listKirakoContacts(): Promise<Array<Doc<"visitors">>> {
  return await t.run(async (ctx) =>
    ctx.db
      .query("visitors")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", kirakoWorkspaceId))
      .collect()
  );
}

async function findKirakoContact(userId: Id<"users">): Promise<Doc<"visitors"> | null> {
  return await t.run(async (ctx) =>
    ctx.db
      .query("visitors")
      .withIndex("by_external_user_id", (q) =>
        q.eq("workspaceId", kirakoWorkspaceId).eq("externalUserId", String(userId))
      )
      .first()
  );
}

beforeEach(async () => {
  for (const key of TRACKED_ENV_KEYS) {
    SAVED_ENV[key] = process.env[key];
    delete process.env[key];
  }
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  t = convexTest(schema, modules);
  kirakoWorkspaceId = await seedWorkspace("Kirako", { subscriptionStatus: null });
  setEnv(KIRAKO_CONTACTS_WORKSPACE_ENV, String(kirakoWorkspaceId));
});

afterEach(() => {
  vi.useRealTimers();
  for (const key of TRACKED_ENV_KEYS) {
    setEnv(key, SAVED_ENV[key]);
  }
});

describe("kirakoContactSync pure helpers", () => {
  it("resolves plan labels across trial, founder, standard and legacy states", () => {
    expect(resolveSyncedPlan(null)).toBe("none");
    expect(resolveSyncedPlan({ status: "trialing" })).toBe("trial");
    expect(resolveSyncedPlan({ status: "trial_expired" })).toBe("trial");
    expect(resolveSyncedPlan({ status: "active", founderPricing: true }, [])).toBe("founder");
    expect(resolveSyncedPlan({ status: "active", founderPricing: false }, [])).toBe("standard");
    expect(
      resolveSyncedPlan(
        { status: "active", founderPricing: true, stripePriceId: "price_founder_m" },
        ["price_founder_m", "price_founder_y"]
      )
    ).toBe("founder");
    // Previously founder, later resubscribed at standard price
    expect(
      resolveSyncedPlan(
        { status: "active", founderPricing: true, stripePriceId: "price_std_m" },
        ["price_founder_m", "price_founder_y"]
      )
    ).toBe("standard");
    expect(resolveSyncedPlan({ status: "past_due", founderPricing: true }, [])).toBe("founder");
    expect(resolveSyncedPlan({ status: "canceled", founderPricing: false }, [])).toBe("standard");
  });

  it("formats signedUpAt as UTC YYYY-MM-DD", () => {
    expect(formatSignedUpAt(Date.UTC(2026, 11, 18, 23, 59, 59))).toBe("2026-12-18");
  });

  it("prefers highest subscription standing, then role, then active workspace", () => {
    const wsTrial = "ws_trial" as Id<"workspaces">;
    const wsActive = "ws_active" as Id<"workspaces">;
    const candidates: PrimaryWorkspaceCandidate[] = [
      {
        workspaceId: wsTrial,
        workspaceName: "Trial WS",
        role: "owner",
        membershipCreatedAt: 100,
        subscription: { status: "trialing" } as Doc<"workspaceSubscriptions">,
      },
      {
        workspaceId: wsActive,
        workspaceName: "Paid WS",
        role: "admin",
        membershipCreatedAt: 200,
        subscription: { status: "active" } as Doc<"workspaceSubscriptions">,
      },
    ];
    expect(pickPrimaryWorkspaceCandidate(candidates, wsTrial)?.workspaceId).toBe(wsActive);
  });
});

describe("kirakoContactSync configuration gating", () => {
  it("is a clean no-op when ANSWEL_SUPPORT_WORKSPACE_ID is unset", async () => {
    setEnv(KIRAKO_CONTACTS_WORKSPACE_ENV, undefined);
    const ws = await seedWorkspace("Acme");
    const userId = await seedUser({ email: "ada@acme.com", name: "Ada", workspaceId: ws });

    const result = await t.mutation(internal.kirakoContactSync.syncUser, { userId });
    expect(result).toEqual({ action: "disabled" });
    expect(await listKirakoContacts()).toHaveLength(0);
  });

  it("refuses manual backfill when ANSWEL_SUPPORT_WORKSPACE_ID is missing or invalid", async () => {
    setEnv(KIRAKO_CONTACTS_WORKSPACE_ENV, undefined);
    await expect(t.mutation(internal.kirakoContactSync.backfillAllUsers, {})).rejects.toThrow(
      KIRAKO_CONTACTS_WORKSPACE_ENV
    );

    setEnv(KIRAKO_CONTACTS_WORKSPACE_ENV, "not_a_valid_id");
    await expect(t.mutation(internal.kirakoContactSync.backfillAllUsers, {})).rejects.toThrow(
      KIRAKO_CONTACTS_WORKSPACE_ENV
    );
  });
});

describe("kirakoContactSync user lifecycle and profile updates", () => {
  it("creates a verified contact with targeting attributes and skips ineligible accounts", async () => {
    setEnv("REVIEW_DEMO_EMAIL", "review@answel.com");
    setEnv("REVIEW_DEMO_CODE", "super-secret-review-code-12345");

    const ws = await seedWorkspace("Acme");
    const verifiedUser = await seedUser({
      email: "Ada@Acme.com",
      name: "Ada Lovelace",
      workspaceId: ws,
      createdAt: Date.UTC(2026, 11, 16, 9, 0, 0),
    });
    const unverifiedUser = await seedUser({
      email: "unverified@acme.com",
      workspaceId: ws,
      verified: false,
    });
    const anonUser = await seedUser({
      email: "anon@acme.com",
      isAnonymous: true,
    });
    const demoUser = await seedUser({
      email: "review@answel.com",
      workspaceId: ws,
    });

    const created = await t.mutation(internal.kirakoContactSync.syncUser, { userId: verifiedUser });
    expect(created.action).toBe("created");

    expect(
      await t.mutation(internal.kirakoContactSync.syncUser, { userId: unverifiedUser })
    ).toEqual({ action: "skipped" });
    expect(await t.mutation(internal.kirakoContactSync.syncUser, { userId: anonUser })).toEqual({
      action: "skipped",
    });
    expect(await t.mutation(internal.kirakoContactSync.syncUser, { userId: demoUser })).toEqual({
      action: "skipped",
    });

    const contacts = await listKirakoContacts();
    expect(contacts).toHaveLength(1);
    const contact = contacts[0];
    expect(contact.email).toBe("ada@acme.com");
    expect(contact.name).toBe("Ada Lovelace");
    expect(contact.externalUserId).toBe(String(verifiedUser));
    expect(contact.identityVerified).toBe(true);
    expect(contact.emailProvenance).toEqual({ email: "ada@acme.com", source: "api" });
    expect(contact.readableId).toBeTruthy();
    expect(contact.customAttributes).toEqual({
      plan: "trial",
      subscriptionStatus: "trialing",
      signedUpAt: "2026-12-16",
      memberCount: 3, // verifiedUser + unverifiedUser + demoUser in ws
      workspace: "Acme",
      workspaceId: String(ws),
    });

    // Re-syncing without changes is a no-op
    const again = await t.mutation(internal.kirakoContactSync.syncUser, { userId: verifiedUser });
    expect(again).toEqual({ action: "unchanged", visitorId: contact._id });
  });

  it("updates contact name on updateMyProfile and completeSignupProfile, and workspace name on rename", async () => {
    const ws = await seedWorkspace("My Workspace");
    const userId = await seedUser({ email: "grace@acme.com", workspaceId: ws });

    await signIn(userId).mutation(api.auth.completeSignupProfile, {
      name: "Grace Hopper",
      workspaceName: "Compiler Labs",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    let contact = await findKirakoContact(userId);
    expect(contact?.name).toBe("Grace Hopper");
    expect(contact?.customAttributes?.workspace).toBe("Compiler Labs");

    await signIn(userId).mutation(api.auth.updateMyProfile, { name: "Rear Admiral Grace" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    contact = await findKirakoContact(userId);
    expect(contact?.name).toBe("Rear Admiral Grace");

    await signIn(userId).mutation(api.workspaces.rename, {
      workspaceId: ws,
      name: "COBOL Corp",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    contact = await findKirakoContact(userId);
    expect(contact?.customAttributes?.workspace).toBe("COBOL Corp");
  });

  it("links to an existing trusted support contact without duplicating and ignores untrusted widget visitors", async () => {
    const ws = await seedWorkspace("Acme");
    const aliceId = await seedUser({ email: "alice@acme.com", name: "Alice", workspaceId: ws });
    const bobId = await seedUser({ email: "bob@acme.com", name: "Bob", workspaceId: ws });

    const { trustedEmailContactId, untrustedWidgetVisitorId } = await t.run(async (ctx) => {
      const now = Date.now();
      const trustedEmailContactId = await ctx.db.insert("visitors", {
        sessionId: "email-existing123",
        workspaceId: kirakoWorkspaceId,
        email: "alice@acme.com",
        emailProvenance: { email: "alice@acme.com", source: "email" },
        customAttributes: { supportTier: "vip" },
        createdAt: now - 1000,
      });
      const untrustedWidgetVisitorId = await ctx.db.insert("visitors", {
        sessionId: "widget-anon-123",
        workspaceId: kirakoWorkspaceId,
        email: "bob@acme.com",
        createdAt: now - 1000,
      });
      return { trustedEmailContactId, untrustedWidgetVisitorId };
    });

    const aliceRes = await t.mutation(internal.kirakoContactSync.syncUser, { userId: aliceId });
    expect(aliceRes).toEqual({ action: "updated", visitorId: trustedEmailContactId });
    const aliceContact = await findKirakoContact(aliceId);
    expect(aliceContact?._id).toBe(trustedEmailContactId);
    // Preserves unrelated custom attributes
    expect(aliceContact?.customAttributes?.supportTier).toBe("vip");
    expect(aliceContact?.customAttributes?.plan).toBe("trial");

    const bobRes = await t.mutation(internal.kirakoContactSync.syncUser, { userId: bobId });
    expect(bobRes.action).toBe("created");
    const bobContact = await findKirakoContact(bobId);
    expect(bobContact?._id).not.toBe(untrustedWidgetVisitorId);
  });
});

describe("kirakoContactSync targeting attributes on billing and membership changes", () => {
  it("updates plan and subscriptionStatus across Stripe webhooks, payment reversals, trial expiry and extension", async () => {
    setEnv("STRIPE_SECRET_KEY", "sk_test_123");
    setEnv("STRIPE_PRICE_ID_FOUNDER_MONTHLY", "price_founder_m");
    setEnv("PLATFORM_ADMIN_EMAILS", "gauthier@kirako.ai");

    const ws = await seedWorkspace("Acme", {
      subscriptionStatus: "trialing",
      trialEndsAt: Date.now() + 2 * DAY_MS,
    });
    const ownerId = await seedUser({ email: "founder@acme.com", name: "Founder", workspaceId: ws });
    const adminId = await seedUser({ email: "gauthier@kirako.ai", workspaceId: kirakoWorkspaceId });

    await t.mutation(internal.kirakoContactSync.syncUser, { userId: ownerId });
    expect((await findKirakoContact(ownerId))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trialing",
      memberCount: 1,
    });

    // Subscribes at founder price
    await t.mutation(internal.billing.subscriptions.applyStripeSubscription, {
      eventCreatedAt: Date.now(),
      workspaceId: String(ws),
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      stripeStatus: "active",
      stripePriceId: "price_founder_m",
      billingInterval: "month",
      currency: "eur",
      currentPeriodEnd: Date.now() + 30 * DAY_MS,
      cancelAtPeriodEnd: false,
      seatQuantity: 0,
      founderPrice: true,
      canceledForNonPayment: false,
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(ownerId))?.customAttributes).toMatchObject({
      plan: "founder",
      subscriptionStatus: "active",
    });

    // Payment fails -> past_due
    await t.mutation(internal.billing.subscriptions.applyStripeSubscription, {
      eventCreatedAt: Date.now() + 1000,
      workspaceId: String(ws),
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      stripeStatus: "past_due",
      stripePriceId: "price_founder_m",
      billingInterval: "month",
      currency: "eur",
      currentPeriodEnd: Date.now() + 30 * DAY_MS,
      cancelAtPeriodEnd: false,
      seatQuantity: 0,
      founderPrice: true,
      canceledForNonPayment: false,
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(ownerId))?.customAttributes).toMatchObject({
      plan: "founder",
      subscriptionStatus: "past_due",
    });

    // Refund -> canceled
    await t.mutation(internal.billing.subscriptions.endSubscriptionForPaymentReversal, {
      eventCreatedAt: Date.now() + 2000,
      stripeSubscriptionId: "sub_1",
      stripeCustomerId: "cus_1",
      reason: "refund",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(ownerId))?.customAttributes).toMatchObject({
      plan: "founder",
      subscriptionStatus: "canceled",
    });

    // Separate workspace: trial expires in runLifecycle, then extended by platform admin
    const trialWs = await seedWorkspace("Beta", {
      subscriptionStatus: "trialing",
      trialEndsAt: Date.now() - 1000,
    });
    const betaOwner = await seedUser({ email: "beta@acme.com", workspaceId: trialWs });
    await t.mutation(internal.kirakoContactSync.syncUser, { userId: betaOwner });

    await t.mutation(internal.billing.subscriptions.runLifecycle, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(betaOwner))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trial_expired",
    });

    await signIn(adminId).mutation(api.platformAdmin.extendTrial, {
      workspaceId: trialWs,
      days: 7,
      reason: "Customer asked for a few more days",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(betaOwner))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trialing",
    });
  });

  it("updates memberCount for all workspace members when members join or leave", async () => {
    const ws = await seedWorkspace("TeamCo");
    const ownerId = await seedUser({ email: "owner@teamco.com", workspaceId: ws, role: "owner" });
    const teammateId = await seedUser({ email: "dev@teamco.com" }); // No workspace yet

    await t.mutation(internal.kirakoContactSync.syncUser, { userId: ownerId });
    await t.mutation(internal.kirakoContactSync.syncUser, { userId: teammateId });

    expect((await findKirakoContact(ownerId))?.customAttributes?.memberCount).toBe(1);
    expect((await findKirakoContact(teammateId))?.customAttributes).toMatchObject({
      plan: "none",
      subscriptionStatus: "none",
      memberCount: 0,
    });

    const membershipId = await signIn(ownerId).mutation(api.workspaceMembers.add, {
      workspaceId: ws,
      userId: teammateId,
      role: "agent",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(ownerId))?.customAttributes?.memberCount).toBe(2);
    expect((await findKirakoContact(teammateId))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trialing",
      memberCount: 2,
      workspace: "TeamCo",
    });

    await signIn(ownerId).mutation(api.workspaceMembers.remove, { membershipId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(ownerId))?.customAttributes?.memberCount).toBe(1);
    const removedAttrs = (await findKirakoContact(teammateId))?.customAttributes;
    expect(removedAttrs).toMatchObject({
      plan: "none",
      subscriptionStatus: "none",
      memberCount: 0,
    });
    expect(removedAttrs?.workspace).toBeUndefined();
    expect(removedAttrs?.workspaceId).toBeUndefined();
  });

  it("syncs users when they create their first workspace or accept an invitation", async () => {
    const invitedUserId = await seedUser({ email: "invitee@teamco.com", name: "Invitee" });
    const soloUserId = await seedUser({ email: "solo@indie.dev", name: "Solo" });

    // User creates their first workspace via createFirstWorkspace
    const { workspaceId: soloWs } = await signIn(soloUserId).mutation(
      api.auth.createFirstWorkspace,
      { name: "Indie App" }
    );
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(soloUserId))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trialing",
      memberCount: 1,
      workspace: "Indie App",
      workspaceId: String(soloWs),
    });

    // Invite the second user into soloWs, then accept the invitation
    const invitationId = await t.run(async (ctx) =>
      ctx.db.insert("workspaceInvitations", {
        workspaceId: soloWs,
        email: "invitee@teamco.com",
        role: "agent",
        invitedBy: soloUserId,
        status: "pending",
        createdAt: Date.now(),
      })
    );
    await signIn(invitedUserId).mutation(api.workspaceMembers.acceptInvitation, { invitationId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await findKirakoContact(invitedUserId))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trialing",
      memberCount: 2,
      workspace: "Indie App",
      workspaceId: String(soloWs),
    });
    expect((await findKirakoContact(soloUserId))?.customAttributes?.memberCount).toBe(2);
  });

  it("matches synced contacts with audience rules on plan, subscriptionStatus, signedUpAt and memberCount", async () => {
    const paidWs = await seedWorkspace("PaidCo", {
      subscriptionStatus: "active",
      founderPricing: true,
    });
    const trialWs = await seedWorkspace("TrialCo", { subscriptionStatus: "trialing" });

    const founder1 = await seedUser({
      email: "f1@paidco.com",
      workspaceId: paidWs,
      createdAt: Date.UTC(2026, 11, 16),
    });
    const founder2 = await seedUser({
      email: "f2@paidco.com",
      workspaceId: paidWs,
      role: "agent",
      createdAt: Date.UTC(2026, 11, 17),
    });
    const trialUser = await seedUser({
      email: "t1@trialco.com",
      workspaceId: trialWs,
      createdAt: Date.UTC(2026, 11, 10),
    });

    await t.mutation(internal.kirakoContactSync.backfillAllUsers, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const matchedIds = await t.run(async (ctx) => {
      const matches = await prepareAudience(
        ctx,
        {
          type: "group",
          operator: "and",
          conditions: [
            {
              type: "condition",
              property: { source: "custom", key: "plan" },
              operator: "equals",
              value: "founder",
            },
            {
              type: "condition",
              property: { source: "custom", key: "subscriptionStatus" },
              operator: "equals",
              value: "active",
            },
            {
              type: "condition",
              property: { source: "custom", key: "memberCount" },
              operator: "greater_than_or_equals",
              value: "2",
            },
            {
              type: "condition",
              property: { source: "custom", key: "signedUpAt" },
              operator: "greater_than",
              value: "2026-12-15",
            },
          ],
        },
        kirakoWorkspaceId
      );
      const contacts = await ctx.db
        .query("visitors")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", kirakoWorkspaceId))
        .collect();
      const matched: string[] = [];
      for (const contact of contacts) {
        if (await matches(contact)) {
          matched.push(contact.externalUserId ?? "");
        }
      }
      return matched.sort();
    });

    expect(matchedIds).toEqual([String(founder1), String(founder2)].sort());
    expect(matchedIds).not.toContain(String(trialUser));
  });
});

describe("kirakoContactSync account and workspace deletion", () => {
  it("deletes the contact immediately on deleteMyAccount and updates remaining workspace members", async () => {
    const ws = await seedWorkspace("SharedCo");
    const ownerId = await seedUser({ email: "owner@shared.com", workspaceId: ws, role: "owner" });
    const memberId = await seedUser({ email: "member@shared.com", workspaceId: ws, role: "agent" });

    await t.mutation(internal.kirakoContactSync.backfillAllUsers, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await findKirakoContact(memberId)).not.toBeNull();
    expect((await findKirakoContact(ownerId))?.customAttributes?.memberCount).toBe(2);

    await signIn(memberId).mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: "member@shared.com",
      deleteWorkspaceIds: [],
    });

    // Contact is removed immediately in the same transaction
    expect(await findKirakoContact(memberId)).toBeNull();

    // Remaining workspace member count updates via scheduled sync
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await findKirakoContact(ownerId))?.customAttributes?.memberCount).toBe(1);
  });

  it("removes contact when a workspace deletion deletes the user account, and refreshes surviving multi-workspace users", async () => {
    const wsA = await seedWorkspace("SoloWS", { subscriptionStatus: "active", founderPricing: true });
    const wsB = await seedWorkspace("BackupWS", { subscriptionStatus: "trialing" });

    const soloUser = await seedUser({ email: "solo@acme.com", workspaceId: wsA, role: "owner" });
    const dualUser = await seedUser({ email: "dual@acme.com", workspaceId: wsA, role: "agent" });
    await t.run(async (ctx) => {
      await ctx.db.insert("workspaceMembers", {
        userId: dualUser,
        workspaceId: wsB,
        role: "owner",
        createdAt: Date.now(),
      });
    });

    await t.mutation(internal.kirakoContactSync.backfillAllUsers, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await findKirakoContact(soloUser)).not.toBeNull();
    expect((await findKirakoContact(dualUser))?.customAttributes).toMatchObject({
      plan: "founder",
      subscriptionStatus: "active",
      workspace: "SoloWS",
    });

    await t.run(async (ctx) => {
      await startDataDeletion(ctx, {
        scope: "workspace",
        workspaceId: wsA,
        reason: "retention_expired",
      });
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Solo user account was deleted with wsA -> contact is gone
    expect(await findKirakoContact(soloUser)).toBeNull();
    // Dual user survived via wsB -> contact stays and reflects BackupWS
    expect((await findKirakoContact(dualUser))?.customAttributes).toMatchObject({
      plan: "trial",
      subscriptionStatus: "trialing",
      workspace: "BackupWS",
      memberCount: 1,
    });
  });
});

describe("kirakoContactSync suppressions and service email isolation", () => {
  it("never re-subscribes unsubscribed, bounced or complained contacts, carries opt-out across email changes, and keeps service emails separate", async () => {
    const ws = await seedWorkspace("Acme", { subscriptionStatus: "trialing" });
    const userId = await seedUser({
      email: "optout@acme.com",
      name: "Opt Out",
      workspaceId: ws,
      role: "owner",
    });

    await t.mutation(internal.kirakoContactSync.syncUser, { userId });

    // User unsubscribes from Kirako campaigns
    await t.run(async (ctx) => {
      await ctx.db.insert("emailSuppressions", {
        workspaceId: kirakoWorkspaceId,
        email: "optout@acme.com",
        reason: "unsubscribed",
        createdAt: Date.now(),
      });
    });

    // Profile update + backfill never remove the suppression
    await signIn(userId).mutation(api.auth.updateMyProfile, { name: "Opt Out Updated" });
    await t.mutation(internal.kirakoContactSync.backfillAllUsers, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const suppressionAfterSync = await t.run(async (ctx) =>
      ctx.db
        .query("emailSuppressions")
        .withIndex("by_workspace_email", (q) =>
          q.eq("workspaceId", kirakoWorkspaceId).eq("email", "optout@acme.com")
        )
        .first()
    );
    expect(suppressionAfterSync?.reason).toBe("unsubscribed");

    // Service emails (billing / trial reminders) are completely outside campaigns and still reach the user
    const trialContext = await t.query(internal.billing.subscriptions.getTrialEndingContext, {
      workspaceId: ws,
    });
    expect(trialContext?.recipients).toContain("optout@acme.com");

    // Changing the user's email carries over the opt-out suppression so they are never re-subscribed
    await t.mutation(internal.auth.fixUserEmail, {
      userId,
      newEmail: "optout-new@acme.com",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const contact = await findKirakoContact(userId);
    expect(contact?.email).toBe("optout-new@acme.com");
    const carriedSuppression = await t.run(async (ctx) =>
      ctx.db
        .query("emailSuppressions")
        .withIndex("by_workspace_email", (q) =>
          q.eq("workspaceId", kirakoWorkspaceId).eq("email", "optout-new@acme.com")
        )
        .first()
    );
    expect(carriedSuppression?.reason).toBe("unsubscribed");

    // Deleting the account removes the contact but keeps emailSuppressions intact
    await t.mutation(internal.accountDeletion.deleteAccountByEmail, {
      email: "optout-new@acme.com",
      deleteWorkspaceIds: [ws],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await findKirakoContact(userId)).toBeNull();
    const suppressionAfterDelete = await t.run(async (ctx) =>
      ctx.db
        .query("emailSuppressions")
        .withIndex("by_workspace_email", (q) =>
          q.eq("workspaceId", kirakoWorkspaceId).eq("email", "optout-new@acme.com")
        )
        .first()
    );
    expect(suppressionAfterDelete?.reason).toBe("unsubscribed");
  });

  it("excludes unsubscribed, bounced, complained and deleted users from emailCampaigns:previewSend", async () => {
    const adminId = await seedUser({
      email: "gauthier@kirako.ai",
      workspaceId: kirakoWorkspaceId,
      role: "owner",
    });
    const ws = await seedWorkspace("Prospects", {
      subscriptionStatus: "active",
      founderPricing: true,
    });
    const activeUser = await seedUser({ email: "active@acme.com", workspaceId: ws, role: "owner" });
    const unsubUser = await seedUser({ email: "unsub@acme.com", workspaceId: ws, role: "agent" });
    const bouncedUser = await seedUser({
      email: "bounced@acme.com",
      workspaceId: ws,
      role: "agent",
    });
    const complainedUser = await seedUser({
      email: "complained@acme.com",
      workspaceId: ws,
      role: "agent",
    });
    const deletedUser = await seedUser({
      email: "deleted@acme.com",
      workspaceId: ws,
      role: "agent",
    });

    await t.mutation(internal.kirakoContactSync.backfillAllUsers, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("emailSuppressions", {
        workspaceId: kirakoWorkspaceId,
        email: "unsub@acme.com",
        reason: "unsubscribed",
        createdAt: now,
      });
      await ctx.db.insert("emailSuppressions", {
        workspaceId: kirakoWorkspaceId,
        email: "bounced@acme.com",
        reason: "bounced",
        createdAt: now,
      });
      await ctx.db.insert("emailSuppressions", {
        workspaceId: kirakoWorkspaceId,
        email: "complained@acme.com",
        reason: "complained",
        createdAt: now,
      });
    });

    // Delete one user account
    await signIn(deletedUser).mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: "deleted@acme.com",
      deleteWorkspaceIds: [],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Ensure sync ran for all users and activeUser is present
    expect(await findKirakoContact(activeUser)).not.toBeNull();
    expect(await findKirakoContact(unsubUser)).not.toBeNull();
    expect(await findKirakoContact(bouncedUser)).not.toBeNull();
    expect(await findKirakoContact(complainedUser)).not.toBeNull();
    expect(await findKirakoContact(deletedUser)).toBeNull();

    const preview = await signIn(adminId).query(api.emailCampaigns.previewSend, {
      workspaceId: kirakoWorkspaceId,
      targeting: {
        type: "condition",
        property: { source: "custom", key: "plan" },
        operator: "equals",
        value: "founder",
      },
    });
    // Only active@acme.com remains eligible (unsub, bounced, complained suppressed; deleted removed)
    expect(preview.recipientCount).toBe(1);
  });
});

describe("kirakoContactSync backfillAllUsers", () => {
  it("paginates across all existing users and is idempotent when run again", async () => {
    const ws1 = await seedWorkspace("One");
    const ws2 = await seedWorkspace("Two", { subscriptionStatus: "active", founderPricing: true });
    const ws3 = await seedWorkspace("Three", { subscriptionStatus: "active", founderPricing: false });

    const u1 = await seedUser({ email: "u1@example.com", name: "User 1", workspaceId: ws1 });
    const u2 = await seedUser({ email: "u2@example.com", name: "User 2", workspaceId: ws2 });
    const u3 = await seedUser({ email: "u3@example.com", name: "User 3", workspaceId: ws3 });
    await seedUser({ email: "unverified@example.com", workspaceId: ws1, verified: false });

    const firstBatch = await t.mutation(internal.kirakoContactSync.backfillAllUsers, {
      batchSize: 2,
    });
    expect(firstBatch.isDone).toBe(false);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const contactsAfterFirst = await listKirakoContacts();
    expect(contactsAfterFirst).toHaveLength(3);
    expect((await findKirakoContact(u1))?.customAttributes?.plan).toBe("trial");
    expect((await findKirakoContact(u2))?.customAttributes?.plan).toBe("founder");
    expect((await findKirakoContact(u3))?.customAttributes?.plan).toBe("standard");

    // Second run: 100% idempotent, zero new contacts, zero updates
    const secondRun = await t.mutation(internal.kirakoContactSync.backfillAllUsers, {
      batchSize: 50,
    });
    expect(secondRun).toEqual({
      created: 0,
      updated: 0,
      unchanged: 3,
      skipped: 1,
      isDone: true,
    });
    expect(await listKirakoContacts()).toHaveLength(3);
  });
});
