import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;

let t: TestConvex;

beforeEach(() => {
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

const audienceRules = {
  type: "group" as const,
  operator: "and" as const,
  conditions: [
    {
      type: "condition" as const,
      property: { source: "system" as const, key: "email" },
      operator: "equals" as const,
      value: "in@example.com",
    },
  ],
};

async function seed() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", {
      name: "Tours audience",
      createdAt: now,
    });

    const insiderId = await ctx.db.insert("visitors", {
      sessionId: "session-insider",
      workspaceId,
      email: "in@example.com",
      createdAt: now,
    });
    const outsiderId = await ctx.db.insert("visitors", {
      sessionId: "session-outsider",
      workspaceId,
      email: "out@example.com",
      createdAt: now,
    });

    const insiderToken = "token-insider";
    const outsiderToken = "token-outsider";
    const expiresAt = now + 60 * 60 * 1000;
    await ctx.db.insert("widgetSessions", {
      token: insiderToken,
      visitorId: insiderId,
      workspaceId,
      identityVerified: false,
      expiresAt,
      createdAt: now,
    });
    await ctx.db.insert("widgetSessions", {
      token: outsiderToken,
      visitorId: outsiderId,
      workspaceId,
      identityVerified: false,
      expiresAt,
      createdAt: now,
    });

    const restrictedId = await ctx.db.insert("tours", {
      workspaceId,
      name: "Pro plan",
      status: "active",
      audienceRules,
      priority: 1,
      createdAt: now,
      updatedAt: now,
    });
    const openId = await ctx.db.insert("tours", {
      workspaceId,
      name: "Welcome",
      status: "active",
      priority: 0,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("tours", {
      workspaceId,
      name: "Draft",
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("tourSteps", {
      workspaceId,
      tourId: restrictedId,
      type: "post",
      order: 0,
      content: "For the matching audience",
      createdAt: now,
      updatedAt: now,
    });

    return {
      workspaceId,
      insiderId,
      outsiderId,
      insiderToken,
      outsiderToken,
      restrictedId,
      openId,
    };
  });
}

function names(tours: Array<{ tour: { name: string } }>) {
  return tours.map((item) => item.tour.name);
}

describe("Tours tab audience (#299)", () => {
  it("hides a tour from a visitor outside its audience and shows it to a visitor inside", async () => {
    const { workspaceId, insiderId, outsiderId, insiderToken, outsiderToken, restrictedId, openId } =
      await seed();

    const outsiderTours = await t.query(api.tours.listAll, {
      workspaceId,
      visitorId: outsiderId,
      sessionToken: outsiderToken,
    });
    expect(names(outsiderTours)).toEqual(["Welcome"]);
    expect(outsiderTours.some((item) => item.tour._id === restrictedId)).toBe(false);

    const insiderTours = await t.query(api.tours.listAll, {
      workspaceId,
      visitorId: insiderId,
      sessionToken: insiderToken,
    });
    expect(names(insiderTours)).toEqual(["Welcome", "Pro plan"]);
    expect(insiderTours.some((item) => item.tour._id === openId)).toBe(true);
  });

  it("still starts any active tour for a visitor outside its audience", async () => {
    const { workspaceId, outsiderId, outsiderToken, restrictedId } = await seed();

    const progressId = await t.mutation(api.tourProgress.start, {
      workspaceId,
      visitorId: outsiderId,
      sessionToken: outsiderToken,
      tourId: restrictedId,
      force: true,
      currentUrl: "https://example.com/app",
    });

    const progress = await t.run(async (ctx) => ctx.db.get(progressId));
    expect(progress?.status).toBe("in_progress");
    expect(progress?.tourId).toBe(restrictedId);
    expect(progress?.visitorId).toBe(outsiderId);

    const listed = await t.query(api.tours.listAll, {
      workspaceId,
      visitorId: outsiderId,
      sessionToken: outsiderToken,
    });
    expect(listed.some((item) => item.tour._id === restrictedId)).toBe(false);

    const forStart = await t.query(api.tours.listAll, {
      workspaceId,
      visitorId: outsiderId,
      sessionToken: outsiderToken,
      includeTourId: restrictedId,
    });
    expect(forStart.some((item) => item.tour._id === restrictedId)).toBe(true);
    expect(forStart.find((item) => item.tour._id === restrictedId)?.steps).toHaveLength(1);
  });
});
