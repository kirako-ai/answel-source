import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Doc, Id } from "../convex/_generated/dataModel";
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
    return await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: Date.now(),
      identityVerificationEnabled: true,
      identityVerificationMode: "optional",
      identitySecret: SECRET,
    });
  });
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
