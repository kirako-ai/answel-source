import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { evaluateRule, prepareAudience } from "../convex/audienceRules";

/**
 * Every message type shown in the widget applies its audience with the same function (#286):
 * no targeting, inline rules, a segment, and a segment that cannot be used.
 */

const modules = import.meta.glob("../convex/**/*.ts");
let t: ReturnType<typeof convexTest>;
beforeEach(() => {
  t = convexTest(schema, modules);
});

const PRO_RULE = {
  type: "condition" as const,
  property: { source: "custom" as const, key: "plan" },
  operator: "equals" as const,
  value: "pro",
};

type Seed = {
  workspaceId: Id<"workspaces">;
  pro: { visitorId: Id<"visitors">; token: string };
  free: { visitorId: Id<"visitors">; token: string };
  segmentId: Id<"segments">;
  foreignSegmentId: Id<"segments">;
  deletedSegmentId: Id<"segments">;
  userId: Id<"users">;
  sessionId: Id<"authSessions">;
};

async function seed(): Promise<Seed> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });

    const visitor = async (plan: string, token: string) => {
      const visitorId = await ctx.db.insert("visitors", {
        sessionId: `s-${plan}`,
        workspaceId,
        customAttributes: { plan, projects: plan === "pro" ? 5 : 1 },
        createdAt: now,
      });
      await ctx.db.insert("widgetSessions", {
        token,
        visitorId,
        workspaceId,
        identityVerified: false,
        expiresAt: now + 3_600_000,
        createdAt: now,
      });
      return { visitorId, token };
    };

    const segment = (workspace: Id<"workspaces">) =>
      ctx.db.insert("segments", {
        workspaceId: workspace,
        name: "Pro",
        audienceRules: PRO_RULE,
        createdAt: now,
        updatedAt: now,
      });

    const userId = await ctx.db.insert("users", {
      email: "admin@example.com",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "owner", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });

    const deletedSegmentId = await segment(workspaceId);
    await ctx.db.delete(deletedSegmentId);

    return {
      workspaceId,
      pro: await visitor("pro", "wst_pro"),
      free: await visitor("free", "wst_free"),
      segmentId: await segment(workspaceId),
      foreignSegmentId: await segment(otherWorkspaceId),
      deletedSegmentId,
      userId,
      sessionId,
    };
  });
}

/** The audiences to try, with the visitors that must see the message. */
function cases(s: Seed): Array<[string, unknown, Array<"pro" | "free">]> {
  return [
    ["no targeting", undefined, ["pro", "free"]],
    ["inline rules", PRO_RULE, ["pro"]],
    ["a segment", { segmentId: s.segmentId }, ["pro"]],
    ["a deleted segment", { segmentId: s.deletedSegmentId }, []],
    ["a segment of another workspace", { segmentId: s.foreignSegmentId }, []],
  ];
}

type Visitor = Seed["pro"];

const messageTypes: Array<{
  name: string;
  insert: (s: Seed, audience: unknown) => Promise<void>;
  isServed: (s: Seed, visitor: Visitor) => Promise<boolean>;
}> = [
  {
    name: "surveys",
    insert: async (s, audience) => {
      await t.run(async (ctx) => {
        await ctx.db.insert("surveys", {
          workspaceId: s.workspaceId,
          name: "NPS",
          format: "small",
          status: "active",
          questions: [],
          audienceRules: audience,
          frequency: "once",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as never);
      });
    },
    isServed: async (s, visitor) => {
      const surveys = await t.query(api.surveys.getActiveSurveys, {
        workspaceId: s.workspaceId,
        visitorId: visitor.visitorId,
        sessionToken: visitor.token,
      });
      return surveys.length > 0;
    },
  },
  {
    name: "product tours",
    insert: async (s, audience) => {
      await t.run(async (ctx) => {
        await ctx.db.insert("tours", {
          workspaceId: s.workspaceId,
          name: "Welcome",
          status: "active",
          audienceRules: audience,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as never);
      });
    },
    isServed: async (s, visitor) => {
      const tours = await t.query(api.tourProgress.getAvailableTours, {
        workspaceId: s.workspaceId,
        visitorId: visitor.visitorId,
        sessionToken: visitor.token,
        currentUrl: "https://example.com/",
      });
      return tours.length > 0;
    },
  },
  {
    name: "checklists",
    insert: async (s, audience) => {
      await t.run(async (ctx) => {
        await ctx.db.insert("checklists", {
          workspaceId: s.workspaceId,
          name: "Onboarding",
          tasks: [{ id: "t1", title: "Start", completionType: "manual" }],
          targeting: audience,
          status: "active",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as never);
      });
    },
    isServed: async (s, visitor) => {
      const checklists = await t.query(api.checklists.getEligible, {
        workspaceId: s.workspaceId,
        visitorId: visitor.visitorId,
        sessionToken: visitor.token,
      });
      return checklists.length > 0;
    },
  },
  {
    name: "in-app messages",
    insert: async (s, audience) => {
      await t.run(async (ctx) => {
        await ctx.db.insert("outboundMessages", {
          workspaceId: s.workspaceId,
          type: "chat",
          name: "Hello",
          content: { text: "Hi" },
          targeting: audience,
          status: "active",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as never);
      });
    },
    isServed: async (s, visitor) => {
      const messages = await t.query(api.outboundMessages.getEligible, {
        workspaceId: s.workspaceId,
        visitorId: visitor.visitorId,
        sessionToken: visitor.token,
        currentUrl: "https://example.com/",
      });
      return messages.length > 0;
    },
  },
  {
    name: "carousels",
    insert: async (s, audience) => {
      await t.run(async (ctx) => {
        await ctx.db.insert("carousels", {
          workspaceId: s.workspaceId,
          name: "Tips",
          screens: [{ id: "screen-1", title: "Tip", body: "Body" }],
          targeting: audience,
          status: "active",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as never);
      });
    },
    isServed: async (s, visitor) => {
      const carousels = await t.query(api.carousels.getEligible, {
        workspaceId: s.workspaceId,
        visitorId: visitor.visitorId,
        sessionToken: visitor.token,
      });
      return carousels.length > 0;
    },
  },
  {
    name: "tooltips",
    insert: async (s, audience) => {
      await t.run(async (ctx) => {
        await ctx.db.insert("tooltips", {
          workspaceId: s.workspaceId,
          name: "Hint",
          elementSelector: "#x",
          content: "Hello",
          triggerType: "hover",
          audienceRules: audience,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        } as never);
      });
    },
    isServed: async (s, visitor) => {
      const tooltips = await t.query(api.tooltips.getAvailableTooltips, {
        workspaceId: s.workspaceId,
        visitorId: visitor.visitorId,
        sessionToken: visitor.token,
        triggerContext: { currentUrl: "https://example.com/" },
      });
      return tooltips.length > 0;
    },
  },
];

describe.each(messageTypes)("$name audience", ({ insert, isServed }) => {
  it.each([0, 1, 2, 3, 4])("applies audience case %i", async (index) => {
    const s = await seed();
    const [, audience, expected] = cases(s)[index];
    await insert(s, audience);

    const served = [];
    if (await isServed(s, s.pro)) served.push("pro");
    if (await isServed(s, s.free)) served.push("free");
    expect(served).toEqual(expected);
  });
});

describe("campaign audiences evaluated once per page", () => {
  it.each([0, 1, 2, 3, 4])(
    "prepareAudience matches evaluateRule, audience case %i",
    async (index) => {
      const s = await seed();
      const [, audience, expected] = cases(s)[index];
      const result = await t.run(async (ctx) => {
        const matches = await prepareAudience(ctx, audience, s.workspaceId);
        const prepared: string[] = [];
        const single: string[] = [];
        for (const name of ["pro", "free"] as const) {
          const visitor = await ctx.db.get(s[name].visitorId);
          if (!visitor) throw new Error("missing visitor");
          if (await matches(visitor)) prepared.push(name);
          if (await evaluateRule(ctx, audience, visitor)) single.push(name);
        }
        return { prepared, single };
      });
      expect(result.prepared).toEqual(expected);
      expect(result.single).toEqual(expected);
    }
  );
});

describe("audience values saved as text by the editor", () => {
  it("compares a numeric attribute with a number typed in the rule", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      await ctx.db.insert("surveys", {
        workspaceId: s.workspaceId,
        name: "Power users",
        format: "small",
        status: "active",
        questions: [],
        audienceRules: {
          type: "condition",
          property: { source: "custom", key: "projects" },
          operator: "greater_than",
          value: "3",
        },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      } as never);
    });
    expect(await messageTypes[0].isServed(s, s.pro)).toBe(true);
    expect(await messageTypes[0].isServed(s, s.free)).toBe(false);
  });
});

describe("editor saves", () => {
  function asAdmin(s: Seed) {
    return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
  }

  it("accepts a segment on a survey and null removes the targeting", async () => {
    const s = await seed();
    const admin = asAdmin(s);
    const surveyId = await admin.mutation(api.surveys.create, {
      workspaceId: s.workspaceId,
      name: "NPS",
      format: "small",
      audienceRules: { segmentId: s.segmentId },
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(surveyId, { status: "active" });
    });
    expect(await messageTypes[0].isServed(s, s.free)).toBe(false);

    await admin.mutation(api.surveys.update, { id: surveyId, audienceRules: null });
    const survey = await t.run(async (ctx) => await ctx.db.get(surveyId));
    expect(survey?.audienceRules).toBeUndefined();
    expect(await messageTypes[0].isServed(s, s.free)).toBe(true);
  });

  it("refuses a segment of another workspace", async () => {
    const s = await seed();
    await expect(
      asAdmin(s).mutation(api.surveys.create, {
        workspaceId: s.workspaceId,
        name: "NPS",
        format: "small",
        audienceRules: { segmentId: s.foreignSegmentId },
      })
    ).rejects.toThrow("Segment not found in workspace");
  });

  it("removes the page rule and the audience of a tour with null", async () => {
    const s = await seed();
    const admin = asAdmin(s);
    const tourId = await admin.mutation(api.tours.create, {
      workspaceId: s.workspaceId,
      name: "Welcome",
      targetingRules: { pageUrl: "/dashboard" },
      audienceRules: { segmentId: s.segmentId },
    });
    await admin.mutation(api.tours.update, {
      id: tourId,
      targetingRules: null,
      audienceRules: null,
    });
    const tour = await t.run(async (ctx) => await ctx.db.get(tourId));
    expect(tour?.targetingRules).toBeUndefined();
    expect(tour?.audienceRules).toBeUndefined();
  });

  it("replaces an older audienceRules field when an in-app message saves its targeting", async () => {
    const s = await seed();
    const messageId = await t.run(async (ctx) =>
      ctx.db.insert("outboundMessages", {
        workspaceId: s.workspaceId,
        type: "chat",
        name: "Hello",
        content: { text: "Hi" },
        audienceRules: PRO_RULE,
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      } as never)
    );
    await asAdmin(s).mutation(api.outboundMessages.update, {
      id: messageId as Id<"outboundMessages">,
      targeting: null,
    });
    expect(await messageTypes[3].isServed(s, s.free)).toBe(true);
  });
});

describe("checklist attribute tasks", () => {
  async function seedChecklist(s: Seed, operator: string, value?: string) {
    return await t.run(async (ctx) =>
      ctx.db.insert("checklists", {
        workspaceId: s.workspaceId,
        name: "Onboarding",
        tasks: [
          {
            id: "projects",
            title: "Create projects",
            completionType: "auto_attribute",
            completionAttribute: { key: "projects", operator, value },
          },
        ],
        status: "active",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    );
  }

  async function completedIds(s: Seed, visitor: Visitor) {
    const [entry] = await t.query(api.checklists.getEligible, {
      workspaceId: s.workspaceId,
      visitorId: visitor.visitorId,
      sessionToken: visitor.token,
    });
    return entry.progress?.completedTaskIds ?? [];
  }

  it.each([
    ["greater_than_or_equals", "5", true, false],
    ["less_than", "2", false, true],
    ["not_equals", "1", true, false],
    ["equals", "5", true, false],
    ["is_set", undefined, true, true],
  ])("shows %s %s as done", async (operator, value, proDone, freeDone) => {
    const s = await seed();
    await seedChecklist(s, operator, value);
    expect((await completedIds(s, s.pro)).includes("projects")).toBe(proDone);
    expect((await completedIds(s, s.free)).includes("projects")).toBe(freeDone);
  });

  it("records an attribute task when an event is checked", async () => {
    const s = await seed();
    const checklistId = await seedChecklist(s, "greater_than", "3");
    await t.mutation(internal.checklists.checkAutoCompletion, {
      visitorId: s.pro.visitorId,
      workspaceId: s.workspaceId,
      eventName: "signed_in",
    });
    const progress = await t.run(async (ctx) =>
      ctx.db
        .query("checklistProgress")
        .withIndex("by_visitor_checklist", (q) =>
          q.eq("visitorId", s.pro.visitorId).eq("checklistId", checklistId)
        )
        .first()
    );
    expect(progress?.completedTaskIds).toEqual(["projects"]);
    expect(progress?.completedAt).toBeDefined();
  });

  it("refuses an attribute task without a key or with an unknown operator", async () => {
    const s = await seed();
    await expect(
      t.withIdentity({ subject: `${s.userId}|${s.sessionId}` }).mutation(api.checklists.create, {
        workspaceId: s.workspaceId,
        name: "Onboarding",
        tasks: [
          {
            id: "t1",
            title: "Bad",
            completionType: "auto_attribute",
            completionAttribute: { key: "projects", operator: "matches" },
          },
        ],
      })
    ).rejects.toThrow("Invalid attribute condition");
  });
});
