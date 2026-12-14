import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { hashApiKey, isWellFormedApiKey } from "../convex/lib/apiKeys";

/** Workspace API keys (#32): creation, authentication on the public API, revocation. */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  // Scheduled jobs stay pending
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Member = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  sessionId: Id<"authSessions">;
};

async function seed(
  options: { name?: string; role?: "owner" | "admin" | "agent" | "viewer" } = {}
): Promise<Member> {
  const { name = "Acme", role = "admin" } = options;
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name, createdAt: now });
    const userId = await ctx.db.insert("users", {
      email: `${role}@${name.toLowerCase()}.test`,
      name: `${name} ${role}`,
      workspaceId,
      role: role === "agent" || role === "viewer" ? "agent" : "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 365 * 24 * 3_600_000,
    });
    return { workspaceId, userId, sessionId };
  });
}

async function addMember(
  workspaceId: Id<"workspaces">,
  role: "admin" | "agent" | "viewer"
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: `${role}-member@acme.test`,
      workspaceId,
      role: role === "admin" ? "admin" : "agent",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 365 * 24 * 3_600_000,
    });
    return { workspaceId, userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function createKey(
  member: Member,
  scope: "read" | "read_write" = "read",
  name = "Production server"
) {
  return await as(member).action(api.apiKeys.create, {
    workspaceId: member.workspaceId,
    name,
    scope,
  });
}

/** GET /v1/me, the public API's first call: which workspace and scope a key opens. */
async function ping(authorization?: string) {
  const response = await t.fetch("/v1/me", {
    method: "GET",
    headers: authorization ? { Authorization: authorization } : {},
  });
  const body = await response.json();
  return {
    status: response.status,
    body:
      response.status === 200
        ? {
            workspace: { id: body.workspace.id, name: body.workspace.name },
            scope: body.apiKey.scope,
          }
        : { error: { code: body.error.code, message: body.error.message } },
  };
}

/** Every document of every table, as JSON text. */
async function dumpDatabase(): Promise<string> {
  return await t.run(async (ctx) => {
    const tables = Object.keys(schema.tables) as Array<keyof typeof schema.tables>;
    const docs: unknown[] = [];
    for (const table of tables) {
      docs.push(...(await ctx.db.query(table).collect()));
    }
    return JSON.stringify(docs);
  });
}

describe("API keys", () => {
  it("creates a key that authenticates the ping route of its workspace", async () => {
    const admin = await seed();
    const created = await createKey(admin, "read_write");

    expect(isWellFormedApiKey(created.key)).toBe(true);
    expect(created.key.startsWith("ans_live_")).toBe(true);
    expect(created.prefix).toBe(created.key.slice(0, "ans_live_".length + 4));

    const response = await ping(`Bearer ${created.key}`);
    expect(response).toEqual({
      status: 200,
      body: { workspace: { id: admin.workspaceId, name: "Acme" }, scope: "read_write" },
    });

    const [listed] = await as(admin).query(api.apiKeys.list, { workspaceId: admin.workspaceId });
    expect(listed).toEqual({
      _id: created.keyId,
      name: "Production server",
      prefix: created.prefix,
      scope: "read_write",
      createdAt: expect.any(Number),
      createdByName: "Acme admin",
      lastUsedAt: expect.any(Number),
      revokedAt: null,
    });
  });

  it("refuses a revoked key", async () => {
    const admin = await seed();
    const created = await createKey(admin);
    expect((await ping(`Bearer ${created.key}`)).status).toBe(200);

    await as(admin).mutation(api.apiKeys.revoke, {
      workspaceId: admin.workspaceId,
      keyId: created.keyId,
    });

    expect(await ping(`Bearer ${created.key}`)).toEqual({
      status: 401,
      body: { error: { code: "invalid_api_key", message: "Missing, invalid or revoked API key." } },
    });
    const [listed] = await as(admin).query(api.apiKeys.list, { workspaceId: admin.workspaceId });
    expect(listed.revokedAt).toEqual(expect.any(Number));
  });

  it("refuses a missing, malformed or unknown key", async () => {
    await seed();
    const unknown = `ans_live_${"A".repeat(40)}`;
    const testMode = `ans_test_${"A".repeat(40)}`;
    for (const authorization of [
      undefined,
      "Bearer",
      "Bearer not-a-key",
      `Basic ${unknown}`,
      `Bearer ${unknown}`,
      `Bearer ${testMode}`,
    ]) {
      expect((await ping(authorization)).status).toBe(401);
    }
  });

  it("gives a key of another workspace access to nothing in this one", async () => {
    const acme = await seed({ name: "Acme" });
    const globex = await seed({ name: "Globex" });
    const globexKey = await createKey(globex);

    // The key opens its own workspace, never another one
    const response = await ping(`Bearer ${globexKey.key}`);
    expect(response.body.workspace).toEqual({ id: globex.workspaceId, name: "Globex" });

    // An admin of Acme can neither see nor revoke Globex's keys
    await expect(
      as(acme).query(api.apiKeys.list, { workspaceId: globex.workspaceId })
    ).rejects.toThrow(/Not a member/);
    await expect(
      as(acme).mutation(api.apiKeys.revoke, {
        workspaceId: acme.workspaceId,
        keyId: globexKey.keyId,
      })
    ).rejects.toThrow(/not found/);
    await expect(
      as(acme).mutation(api.apiKeys.revoke, {
        workspaceId: globex.workspaceId,
        keyId: globexKey.keyId,
      })
    ).rejects.toThrow(/Permission denied/);
    expect(await as(acme).query(api.apiKeys.list, { workspaceId: acme.workspaceId })).toEqual([]);
    expect((await ping(`Bearer ${globexKey.key}`)).status).toBe(200);
  });

  it("stores the key nowhere in clear and never logs it", async () => {
    const logged: string[] = [];
    for (const method of ["log", "info", "warn", "error", "debug"] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(
          args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" ")
        );
      });
    }
    const admin = await seed();
    const created = await createKey(admin);
    await ping(`Bearer ${created.key}`);
    await as(admin).mutation(api.apiKeys.revoke, {
      workspaceId: admin.workspaceId,
      keyId: created.keyId,
    });
    await ping(`Bearer ${created.key}`);

    const secret = created.key.slice("ans_live_".length);
    const database = await dumpDatabase();
    expect(database).not.toContain(secret);
    expect(logged.join("\n")).not.toContain(secret);

    const stored = await t.run(async (ctx) => ctx.db.get(created.keyId));
    expect(stored?.keyHash).toBe(await hashApiKey(created.key));
    expect(stored?.prefix).toBe(created.prefix);

    const keys = await as(admin).query(api.apiKeys.list, { workspaceId: admin.workspaceId });
    expect(JSON.stringify(keys)).not.toContain(stored!.keyHash);
  });

  it("generates a different key each time", async () => {
    const admin = await seed();
    const first = await createKey(admin);
    const second = await createKey(admin);
    expect(first.key).not.toBe(second.key);
  });

  it("records the last use to the minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T10:00:00Z"));
    const admin = await seed();
    const created = await createKey(admin);
    const lastUsedAt = async () =>
      (await t.run(async (ctx) => ctx.db.get(created.keyId)))?.lastUsedAt;

    expect(await lastUsedAt()).toBeUndefined();
    await ping(`Bearer ${created.key}`);
    const first = await lastUsedAt();
    expect(first).toBe(Date.parse("2026-12-13T10:00:00Z"));

    vi.setSystemTime(new Date("2026-12-13T10:00:30Z"));
    await ping(`Bearer ${created.key}`);
    expect(await lastUsedAt()).toBe(first);

    vi.setSystemTime(new Date("2026-12-13T10:01:30Z"));
    await ping(`Bearer ${created.key}`);
    expect(await lastUsedAt()).toBe(Date.parse("2026-12-13T10:01:30Z"));
  });

  it("is managed only by the roles that manage the workspace settings", async () => {
    const owner = await seed({ role: "owner" });
    const admin = await addMember(owner.workspaceId, "admin");
    const agent = await addMember(owner.workspaceId, "agent");
    const viewer = await addMember(owner.workspaceId, "viewer");

    const ownerKey = await createKey(owner);
    await createKey(admin);

    for (const member of [agent, viewer]) {
      await expect(createKey(member)).rejects.toThrow(/Permission denied/);
      expect(
        await as(member).query(api.apiKeys.list, { workspaceId: owner.workspaceId })
      ).toBeNull();
      await expect(
        as(member).mutation(api.apiKeys.revoke, {
          workspaceId: owner.workspaceId,
          keyId: ownerKey.keyId,
        })
      ).rejects.toThrow(/Permission denied/);
    }
    await expect(
      t.action(api.apiKeys.create, { workspaceId: owner.workspaceId, name: "x", scope: "read" })
    ).rejects.toThrow();
  });

  it("validates the name", async () => {
    const admin = await seed();
    await expect(createKey(admin, "read", "   ")).rejects.toThrow(/name/);
    await expect(createKey(admin, "read", "x".repeat(61))).rejects.toThrow(/name/);
    const created = await createKey(admin, "read", "  CI  ");
    const [listed] = await as(admin).query(api.apiKeys.list, { workspaceId: admin.workspaceId });
    expect(listed).toMatchObject({ _id: created.keyId, name: "CI" });
  });

  it("refuses new keys in a read-only workspace but still revokes", async () => {
    const previousStripeKey = process.env.STRIPE_SECRET_KEY;
    // Billing enforced, dummy value: nothing reaches Stripe
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    try {
      const admin = await seed();
      const created = await createKey(admin);
      await t.run(async (ctx) => {
        const now = Date.now();
        const subscriptionId = await startWorkspaceTrial(ctx, admin.workspaceId, now);
        await ctx.db.patch(subscriptionId, {
          status: "trial_expired",
          trialEndsAt: now - 1000,
          readOnlySince: now - 1000,
        });
      });

      await expect(createKey(admin)).rejects.toThrow(/read-only/);
      await as(admin).mutation(api.apiKeys.revoke, {
        workspaceId: admin.workspaceId,
        keyId: created.keyId,
      });
      expect((await ping(`Bearer ${created.key}`)).status).toBe(401);
    } finally {
      if (previousStripeKey === undefined) {
        delete process.env.STRIPE_SECRET_KEY;
      } else {
        process.env.STRIPE_SECRET_KEY = previousStripeKey;
      }
    }
  });

  it("caps the active keys of a workspace", async () => {
    const admin = await seed();
    await t.run(async (ctx) => {
      for (let index = 0; index < 20; index += 1) {
        await ctx.db.insert("apiKeys", {
          workspaceId: admin.workspaceId,
          name: `Key ${index}`,
          prefix: "ans_live_xxxx",
          keyHash: `hash-${index}`,
          scope: "read",
          createdBy: admin.userId,
          createdAt: Date.now(),
        });
      }
    });
    await expect(createKey(admin)).rejects.toThrow(/20 active keys/);
  });

  it("always lists active keys and counts them exactly, whatever the number of revoked keys", async () => {
    const admin = await seed();
    const kept = await createKey(admin, "read", "Kept key");
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let i = 0; i < 120; i++) {
        await ctx.db.insert("apiKeys", {
          workspaceId: admin.workspaceId,
          name: `Rotated ${i}`,
          prefix: "ans_live_xxxx",
          keyHash: `revoked-hash-${i}`,
          scope: "read",
          createdBy: admin.userId,
          createdAt: now + i + 1,
          revokedAt: now + i + 1,
          revokedBy: admin.userId,
        });
      }
    });

    const listed = await as(admin).query(api.apiKeys.list, { workspaceId: admin.workspaceId });
    expect(listed.some((key) => key._id === kept.keyId && key.revokedAt === null)).toBe(true);

    for (let i = 0; i < 19; i++) {
      await createKey(admin, "read", `Key ${i}`);
    }
    await expect(createKey(admin)).rejects.toThrow(/20 active keys/);
  });
});
