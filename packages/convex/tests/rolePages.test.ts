import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/**
 * Pages opened by an agent or a read-only member (#317): the queries a page runs on load return
 * an empty result instead of an error, the page shows an access-denied state, and the export
 * stays closed.
 */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  t = convexTest(schema, modules);
});

type Seed = {
  workspaceId: Id<"workspaces">;
  admin: ReturnType<typeof t.withIdentity>;
  agent: ReturnType<typeof t.withIdentity>;
  viewer: ReturnType<typeof t.withIdentity>;
  outsider: ReturnType<typeof t.withIdentity>;
  agentUserId: Id<"users">;
};

async function seed(): Promise<Seed> {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
    const make = async (
      name: string,
      memberOf: Id<"workspaces">,
      role: "admin" | "agent" | "viewer"
    ) => {
      const userId = await ctx.db.insert("users", {
        email: `${name}@acme.test`,
        name,
        workspaceId: memberOf,
        // The legacy `users.role` field has no "viewer": the membership holds the real role.
        role: role === "viewer" ? "agent" : role,
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId: memberOf,
        role,
        createdAt: now,
      });
      const sessionId = await ctx.db.insert("authSessions", {
        userId,
        expirationTime: now + 3_600_000,
      });
      return { userId, subject: `${userId}|${sessionId}` };
    };
    return {
      workspaceId,
      admin: await make("admin", workspaceId, "admin"),
      agent: await make("agent", workspaceId, "agent"),
      viewer: await make("viewer", workspaceId, "viewer"),
      outsider: await make("outsider", otherWorkspaceId, "admin"),
    };
  });
  return {
    workspaceId: ids.workspaceId,
    admin: t.withIdentity({ subject: ids.admin.subject }),
    agent: t.withIdentity({ subject: ids.agent.subject }),
    viewer: t.withIdentity({ subject: ids.viewer.subject }),
    outsider: t.withIdentity({ subject: ids.outsider.subject }),
    t,
    agentUserId: ids.agent.userId,
  };
}

async function setCustomPermissions(s: Seed, permissions: string[]) {
  await t.run(async (ctx) => {
    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user_workspace", (q) =>
        q.eq("userId", s.agentUserId).eq("workspaceId", s.workspaceId)
      )
      .first();
    await ctx.db.patch(membership!._id, { permissions });
  });
}

describe("page queries for a member without the permission", () => {
  it("survey list is empty for the agent and the viewer, full for the admin", async () => {
    const s = await seed();
    await s.admin.mutation(api.surveys.create, {
      workspaceId: s.workspaceId,
      name: "NPS",
      format: "small",
    });
    const args = { workspaceId: s.workspaceId };
    expect(await s.admin.query(api.surveys.list, args)).toHaveLength(1);
    expect(await s.agent.query(api.surveys.list, args)).toEqual([]);
    expect(await s.viewer.query(api.surveys.list, args)).toEqual([]);
  });

  it("survey page: get is null, export and creation stay closed to the agent", async () => {
    const s = await seed();
    const surveyId = await s.admin.mutation(api.surveys.create, {
      workspaceId: s.workspaceId,
      name: "NPS",
      format: "small",
    });
    expect(await s.agent.query(api.surveys.get, { id: surveyId })).toBeNull();
    await expect(s.agent.mutation(api.surveys.exportResponsesCsv, { surveyId })).rejects.toThrow(
      /Permission denied: data\.export/
    );
    await expect(
      s.agent.mutation(api.surveys.create, {
        workspaceId: s.workspaceId,
        name: "Nope",
        format: "small",
      })
    ).rejects.toThrow(/Permission denied: settings\.workspace/);
    await expect(
      s.admin.mutation(api.surveys.exportResponsesCsv, { surveyId })
    ).resolves.toBeDefined();
  });

  it("campaign page: the four lists are empty instead of throwing", async () => {
    const s = await seed();
    await s.admin.mutation(api.carousels.create, {
      workspaceId: s.workspaceId,
      name: "Carousel",
      screens: [{ id: "screen-1", title: "Hi", body: "Body" }],
    });
    const args = { workspaceId: s.workspaceId };
    expect(await s.admin.query(api.carousels.list, args)).toHaveLength(1);
    for (const member of [s.agent, s.viewer]) {
      expect(await member.query(api.carousels.list, args)).toEqual([]);
      expect(await member.query(api.emailCampaigns.list, args)).toEqual([]);
      expect(await member.query(api.pushCampaigns.list, args)).toEqual([]);
      expect(await member.query(api.series.list, args)).toEqual([]);
    }
  });

  it("outbound, tooltips, segments and tours: empty for a member without the permission", async () => {
    const s = await seed();
    const args = { workspaceId: s.workspaceId };
    for (const member of [s.agent, s.viewer]) {
      expect(await member.query(api.outboundMessages.list, args)).toEqual([]);
      expect(await member.query(api.tooltips.list, args)).toEqual([]);
      expect(await member.query(api.segments.list, args)).toEqual([]);
      expect(await member.query(api.tours.list, args)).toEqual([]);
      expect(await member.query(api.tours.listStats, args)).toEqual([]);
    }
  });

  it("the inbox reads snippets: the viewer gets an empty list, not an error", async () => {
    const s = await seed();
    const args = { workspaceId: s.workspaceId };
    expect(await s.agent.query(api.snippets.list, args)).toEqual([]);
    expect(await s.viewer.query(api.snippets.list, args)).toEqual([]);
    expect(await s.viewer.query(api.checklists.list, args)).toEqual([]);
  });

  it("a member of another workspace is still refused", async () => {
    const s = await seed();
    const args = { workspaceId: s.workspaceId };
    await expect(s.outsider.query(api.carousels.list, args)).rejects.toThrow(/Not a member/);
    await expect(s.outsider.query(api.emailCampaigns.list, args)).rejects.toThrow(/Not a member/);
    await expect(s.outsider.query(api.tours.list, args)).rejects.toThrow(/Not a member/);
  });

  it("a custom permission list lets an agent in", async () => {
    const s = await seed();
    await setCustomPermissions(s, ["settings.workspace"]);
    await s.admin.mutation(api.carousels.create, {
      workspaceId: s.workspaceId,
      name: "Carousel",
      screens: [{ id: "screen-1", title: "Hi", body: "Body" }],
    });
    expect(await s.agent.query(api.carousels.list, { workspaceId: s.workspaceId })).toHaveLength(1);
  });
});

describe("workspaceMembers.getMyPermissions", () => {
  it("gives each role its own permissions", async () => {
    const s = await seed();
    const args = { workspaceId: s.workspaceId };
    const admin = await s.admin.query(api.workspaceMembers.getMyPermissions, args);
    const agent = await s.agent.query(api.workspaceMembers.getMyPermissions, args);
    const viewer = await s.viewer.query(api.workspaceMembers.getMyPermissions, args);
    expect(admin).toContain("settings.workspace");
    expect(admin).toContain("data.export");
    expect(agent).toContain("conversations.reply");
    expect(agent).not.toContain("settings.workspace");
    expect(agent).not.toContain("data.export");
    expect(viewer).toContain("conversations.read");
    expect(viewer).not.toContain("conversations.reply");
    expect(viewer).not.toContain("settings.workspace");
  });

  it("uses the custom list when one is set, and is null for a non-member", async () => {
    const s = await seed();
    await setCustomPermissions(s, ["tours.manage"]);
    const args = { workspaceId: s.workspaceId };
    expect(await s.agent.query(api.workspaceMembers.getMyPermissions, args)).toEqual([
      "tours.manage",
    ]);
    expect(await s.outsider.query(api.workspaceMembers.getMyPermissions, args)).toBeNull();
  });

  it("is null when signed out instead of failing (#488)", async () => {
    const s = await seed();
    expect(
      await s.t.query(api.workspaceMembers.getMyPermissions, { workspaceId: s.workspaceId })
    ).toBeNull();
  });
});
