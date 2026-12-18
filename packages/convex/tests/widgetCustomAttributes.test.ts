import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { startWorkspaceTrial } from "../convex/billing/access";
import type { SeriesEntryTrigger } from "../convex/series/contracts";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;

type BootArgs = {
  workspaceId: Id<"workspaces">;
  sessionId: string;
  email?: string;
  name?: string;
  externalUserId?: string;
  userHash?: string;
  customAttributes?: Record<string, unknown>;
};
type BootResult = { visitor: Doc<"visitors">; sessionToken: string; expiresAt: number };

const BOOT = makeFunctionReference<"mutation", BootArgs, BootResult>("widgetSessions:boot");
const REVOKE = makeFunctionReference<"mutation", { sessionToken: string }, { success: boolean }>(
  "widgetSessions:revoke"
);
const VALIDATE = makeFunctionReference<
  "query",
  { workspaceId: Id<"workspaces">; sessionToken: string },
  { valid: boolean; visitorId?: Id<"visitors"> }
>("widgetSessions:validateSessionToken");
const IDENTIFY = makeFunctionReference<
  "mutation",
  {
    visitorId?: Id<"visitors">;
    sessionToken?: string;
    email?: string;
    name?: string;
    externalUserId?: string;
    userHash?: string;
    customAttributes?: Record<string, unknown>;
  },
  Doc<"visitors"> | null
>("visitors:identify");

const SECRET = "test-custom-attrs-secret";

function userHash(userId: string): string {
  return createHmac("sha256", SECRET).update(userId).digest("hex");
}

beforeEach(() => {
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

async function seedWorkspace() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: now,
      identityVerificationEnabled: true,
      identityVerificationMode: "optional",
      identitySecret: SECRET,
    });
    await startWorkspaceTrial(ctx, workspaceId, now);
    return workspaceId;
  });
}

async function seedActiveSeries(
  workspaceId: Id<"workspaces">,
  name: string,
  entryTriggers: SeriesEntryTrigger[]
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const seriesId = await ctx.db.insert("series", {
      workspaceId,
      name,
      status: "active",
      entryTriggers,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("seriesBlocks", {
      seriesId,
      type: "wait",
      position: { x: 0, y: 0 },
      config: { waitType: "duration", waitDuration: 1, waitUnit: "days" },
      createdAt: now,
      updatedAt: now,
    });
    return seriesId;
  });
}

async function listSeriesProgress(seriesId: Id<"series">, visitorId: Id<"visitors">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("seriesProgress")
      .withIndex("by_visitor_series", (q) => q.eq("visitorId", visitorId).eq("seriesId", seriesId))
      .collect()
  );
}

async function countScheduledFunctions() {
  return await t.run(
    async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).length
  );
}

describe("customAttributes merge on boot and identify (#285)", () => {
  it("merges customAttributes across widgetSessions:boot reloads instead of overwriting them", async () => {
    const workspaceId = await seedWorkspace();

    const firstBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_boot_merge",
      customAttributes: { plan: "pro", seats: 3, trial: true },
    });
    expect(firstBoot.visitor.customAttributes).toEqual({ plan: "pro", seats: 3, trial: true });

    // Next page load without customAttributes keeps everything
    const reloadWithoutAttrs = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_boot_merge",
    });
    expect(reloadWithoutAttrs.visitor.customAttributes).toEqual({
      plan: "pro",
      seats: 3,
      trial: true,
    });

    // Next load updates one key, removes one with null, keeps omitted keys
    const reloadWithPatch = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_boot_merge",
      customAttributes: { seats: 5, role: "admin", trial: null },
    });
    expect(reloadWithPatch.visitor.customAttributes).toEqual({
      plan: "pro",
      seats: 5,
      role: "admin",
    });
  });

  it("merges customAttributes in visitors:identify and deletes keys set to null", async () => {
    const workspaceId = await seedWorkspace();

    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_identify_merge",
      customAttributes: { plan: "starter", source: "landing", legacy: "yes" },
    });

    const updated = await t.mutation(IDENTIFY, {
      visitorId: boot.visitor._id,
      sessionToken: boot.sessionToken,
      name: "Jane",
      customAttributes: { plan: "pro", seats: 10, legacy: null },
    });

    expect(updated?.customAttributes).toEqual({
      plan: "pro",
      source: "landing",
      seats: 10,
    });
  });

  it("merges customAttributes across anonymous visitor, verified contact, and identify patch", async () => {
    const workspaceId = await seedWorkspace();

    const contactId = await t.run(async (ctx) => {
      return await ctx.db.insert("visitors", {
        sessionId: "session_canonical",
        workspaceId,
        externalUserId: "usr_42",
        identityVerified: true,
        customAttributes: { plan: "enterprise", region: "eu", removable: "old" },
        createdAt: Date.now() - 10_000,
      });
    });

    const anonBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_anon_browser",
      customAttributes: { utm_source: "docs", region: "us" },
    });

    const merged = await t.mutation(IDENTIFY, {
      visitorId: anonBoot.visitor._id,
      sessionToken: anonBoot.sessionToken,
      externalUserId: "usr_42",
      userHash: userHash("usr_42"),
      customAttributes: { seats: 25, removable: null },
    });

    expect(merged?._id).toBe(contactId);
    // Canonical attributes win over anonymous ones; omitted keys stay; null deletes
    expect(merged?.customAttributes).toEqual({
      utm_source: "docs",
      plan: "enterprise",
      region: "eu",
      seats: 25,
    });
  });

  it("preserves #264 isolation: unverified identify never merges into an existing contact", async () => {
    const workspaceId = await seedWorkspace();

    const contactId = await t.run(async (ctx) => {
      return await ctx.db.insert("visitors", {
        sessionId: "session_existing_verified",
        workspaceId,
        externalUserId: "usr_victim",
        identityVerified: true,
        customAttributes: { secretAttr: "keep" },
        createdAt: Date.now() - 10_000,
      });
    });

    const attackerBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_attacker",
    });

    const result = await t.mutation(IDENTIFY, {
      visitorId: attackerBoot.visitor._id,
      sessionToken: attackerBoot.sessionToken,
      externalUserId: "usr_victim",
      customAttributes: { secretAttr: null, hijacked: true },
    });

    expect(result?._id).toBe(attackerBoot.visitor._id);
    const victim = await t.run(async (ctx) => await ctx.db.get(contactId));
    expect(victim?.customAttributes).toEqual({ secretAttr: "keep" });
  });

  it("invalidates the session token on widgetSessions:revoke", async () => {
    const workspaceId = await seedWorkspace();
    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_revoke_test",
    });

    const before = await t.query(VALIDATE, {
      workspaceId,
      sessionToken: boot.sessionToken,
    });
    expect(before.valid).toBe(true);

    await t.mutation(REVOKE, { sessionToken: boot.sessionToken });

    const after = await t.query(VALIDATE, {
      workspaceId,
      sessionToken: boot.sessionToken,
    });
    expect(after.valid).toBe(false);
  });
});

describe("series entry triggers on widgetSessions:boot (#547)", () => {
  it("enrolls the contact when a custom attribute changes on boot, and schedules nothing when the next boot repeats the same value", async () => {
    const workspaceId = await seedWorkspace();
    const seriesId = await seedActiveSeries(workspaceId, "Upgrade onboarding", [
      { source: "visitor_attribute_changed", attributeKey: "plan", toValue: "upgraded" },
    ]);

    const firstBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_boot",
      email: "ada@example.com",
      name: "Ada",
      externalUserId: "usr_ada",
      customAttributes: { plan: "free" },
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await listSeriesProgress(seriesId, firstBoot.visitor._id)).toHaveLength(0);

    // Reload with plan changed to "upgraded": enrolls the contact in the series
    const upgradedBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_boot",
      email: "ada@example.com",
      name: "Ada",
      externalUserId: "usr_ada",
      customAttributes: { plan: "upgraded" },
    });
    expect(upgradedBoot.visitor._id).toBe(firstBoot.visitor._id);
    expect(upgradedBoot.visitor.customAttributes).toEqual({ plan: "upgraded" });

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const progress = await listSeriesProgress(seriesId, firstBoot.visitor._id);
    expect(progress).toHaveLength(1);
    const updatedSeries = await t.run((ctx) => ctx.db.get(seriesId));
    expect(updatedSeries?.stats?.entered).toBe(1);

    // Activate a second series watching the same attribute transition, then reload with the same value
    const lateSeriesId = await seedActiveSeries(workspaceId, "Late upgrade series", [
      { source: "visitor_attribute_changed", attributeKey: "plan", toValue: "upgraded" },
    ]);
    const scheduledBeforeReload = await countScheduledFunctions();

    await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_boot",
      email: "ada@example.com",
      name: "Ada",
      externalUserId: "usr_ada",
      customAttributes: { plan: "upgraded" },
    });

    // No change happened, so no series trigger job is scheduled and the late series does not enroll
    expect(await countScheduledFunctions()).toBe(scheduledBeforeReload);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await listSeriesProgress(lateSeriesId, firstBoot.visitor._id)).toHaveLength(0);
    const lateSeries = await t.run((ctx) => ctx.db.get(lateSeriesId));
    expect(lateSeries?.stats?.entered ?? 0).toBe(0);
  });

  it("enrolls a new visitor created with a matching custom attribute, while respecting fromValue", async () => {
    const workspaceId = await seedWorkspace();
    const anyFromSeriesId = await seedActiveSeries(workspaceId, "Any plan upgraded", [
      { source: "visitor_attribute_changed", attributeKey: "plan", toValue: "upgraded" },
    ]);
    const fromFreeSeriesId = await seedActiveSeries(workspaceId, "Free to upgraded", [
      {
        source: "visitor_attribute_changed",
        attributeKey: "plan",
        fromValue: "free",
        toValue: "upgraded",
      },
    ]);

    const firstBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_new_visitor",
      customAttributes: { plan: "upgraded" },
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await listSeriesProgress(anyFromSeriesId, firstBoot.visitor._id)).toHaveLength(1);
    expect(await listSeriesProgress(fromFreeSeriesId, firstBoot.visitor._id)).toHaveLength(0);
  });

  it("triggers visitor_state_changed only when email, name, or externalUserId actually changes on boot", async () => {
    const workspaceId = await seedWorkspace();
    const emailSeriesId = await seedActiveSeries(workspaceId, "Email added", [
      { source: "visitor_state_changed", attributeKey: "email" },
    ]);

    const anonBoot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_state",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await listSeriesProgress(emailSeriesId, anonBoot.visitor._id)).toHaveLength(0);

    await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_state",
      email: "grace@example.com",
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await listSeriesProgress(emailSeriesId, anonBoot.visitor._id)).toHaveLength(1);

    const lateEmailSeriesId = await seedActiveSeries(workspaceId, "Late email series", [
      { source: "visitor_state_changed", attributeKey: "email" },
    ]);
    const scheduledBeforeReload = await countScheduledFunctions();

    await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_series_state",
      email: "grace@example.com",
    });
    expect(await countScheduledFunctions()).toBe(scheduledBeforeReload);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await listSeriesProgress(lateEmailSeriesId, anonBoot.visitor._id)).toHaveLength(0);
  });
});
