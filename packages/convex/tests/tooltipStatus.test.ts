import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

/** Tooltip draft / active status (#235) and the per-tour counts of the tours list. */

const modules = import.meta.glob("../convex/**/*.ts");
let t: ReturnType<typeof convexTest>;
beforeEach(() => {
  t = convexTest(schema, modules);
});

const NOW = Date.now();

async function seed() {
  return await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: NOW });
    const userId = await ctx.db.insert("users", {
      email: "owner@example.com",
      name: "Owner",
      workspaceId,
      role: "admin",
      createdAt: NOW,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: NOW });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: NOW + 3_600_000,
    });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "visitor-session",
      workspaceId,
      createdAt: NOW,
    });
    await ctx.db.insert("widgetSessions", {
      token: "wst_status",
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: NOW + 3_600_000,
      createdAt: NOW,
    });
    return { workspaceId, userId, sessionId, visitorId };
  });
}

function asMember(s: { userId: Id<"users">; sessionId: Id<"authSessions"> }) {
  return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
}

const tooltipArgs = {
  name: "Help",
  elementSelector: "#help",
  content: "Hello",
  triggerType: "hover" as const,
};

async function visibleNames(s: Awaited<ReturnType<typeof seed>>) {
  const tooltips = await t.query(api.tooltips.getAvailableTooltips, {
    workspaceId: s.workspaceId,
    visitorId: s.visitorId,
    sessionToken: "wst_status",
  });
  return tooltips.map((tooltip) => tooltip.name).sort();
}

describe("tooltip status", () => {
  it("creates a draft tooltip by default and does not serve it to the widget", async () => {
    const s = await seed();
    const id = await asMember(s).mutation(api.tooltips.create, {
      workspaceId: s.workspaceId,
      ...tooltipArgs,
    });

    const stored = await t.run(async (ctx) => ctx.db.get(id));
    expect(stored?.status).toBe("draft");
    expect(await visibleNames(s)).toEqual([]);
  });

  it("serves the tooltip once it is activated and hides it again when set back to draft", async () => {
    const s = await seed();
    const member = asMember(s);
    const id = await member.mutation(api.tooltips.create, {
      workspaceId: s.workspaceId,
      ...tooltipArgs,
    });

    await member.mutation(api.tooltips.update, { id, status: "active" });
    expect(await visibleNames(s)).toEqual(["Help"]);

    await member.mutation(api.tooltips.update, { id, status: "draft" });
    expect(await visibleNames(s)).toEqual([]);
  });

  it("can be created active", async () => {
    const s = await seed();
    await asMember(s).mutation(api.tooltips.create, {
      workspaceId: s.workspaceId,
      ...tooltipArgs,
      status: "active",
    });
    expect(await visibleNames(s)).toEqual(["Help"]);
  });

  it("keeps serving tooltips saved before statuses existed", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      await ctx.db.insert("tooltips", {
        workspaceId: s.workspaceId,
        ...tooltipArgs,
        name: "Legacy",
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("tooltips", {
        workspaceId: s.workspaceId,
        ...tooltipArgs,
        name: "Draft",
        status: "draft",
        createdAt: NOW,
        updatedAt: NOW,
      });
    });
    expect(await visibleNames(s)).toEqual(["Legacy"]);
  });

  it("keeps the status when other fields are edited", async () => {
    const s = await seed();
    const member = asMember(s);
    const id = await member.mutation(api.tooltips.create, {
      workspaceId: s.workspaceId,
      ...tooltipArgs,
      status: "active",
    });
    await member.mutation(api.tooltips.update, { id, content: "Changed" });
    const stored = await t.run(async (ctx) => ctx.db.get(id));
    expect(stored?.status).toBe("active");
  });
});

describe("tour stats", () => {
  it("counts started, completed and dismissed visitors per tour", async () => {
    const s = await seed();
    const { tourId, emptyTourId } = await t.run(async (ctx) => {
      const tourBase = {
        workspaceId: s.workspaceId,
        status: "active" as const,
        createdAt: NOW,
        updatedAt: NOW,
      };
      const tourId = await ctx.db.insert("tours", { ...tourBase, name: "Welcome" });
      const emptyTourId = await ctx.db.insert("tours", { ...tourBase, name: "Unseen" });
      const statuses = ["completed", "completed", "dismissed", "in_progress", "snoozed"] as const;
      for (const [index, status] of statuses.entries()) {
        const visitorId = await ctx.db.insert("visitors", {
          sessionId: `s${index}`,
          workspaceId: s.workspaceId,
          createdAt: NOW,
        });
        await ctx.db.insert("tourProgress", {
          visitorId,
          tourId,
          currentStep: 0,
          status,
          createdAt: NOW,
          updatedAt: NOW,
        });
      }
      return { tourId, emptyTourId };
    });

    const stats = await asMember(s).query(api.tours.listStats, { workspaceId: s.workspaceId });
    const byTour = new Map(stats.map((row) => [row.tourId, row]));
    expect(byTour.get(tourId)).toMatchObject({ started: 5, completed: 2, dismissed: 1, capped: false });
    expect(byTour.get(emptyTourId)).toMatchObject({ started: 0, completed: 0, dismissed: 0 });
  });
});
