import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { LEAD_MESSAGE_SENDER_ID } from "../convex/visitorAgent";
import { startDataDeletion } from "../convex/dataDeletion";
import { reassignVisitorLinksBeforeDeletion } from "../convex/visitors/helpers";

/** Agent for visitors who are not customers yet (#18): settings, leads, booking clicks. */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  // Scheduled jobs (notifications, crawls) run only when a test asks for them
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

async function seed() {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      createdAt: now,
    });
    const sessionToken = "wst_visitor_agent";
    await ctx.db.insert("widgetSessions", {
      token: sessionToken,
      visitorId,
      workspaceId,
      identityVerified: false,
      expiresAt: now + 3_600_000,
      createdAt: now,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      unreadByVisitor: 0,
      unreadByAgent: 0,
    });
    const userId = await ctx.db.insert("users", {
      email: "owner@example.com",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const authSessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { workspaceId, visitorId, sessionToken, conversationId, userId, authSessionId };
  });
}

type Seed = Awaited<ReturnType<typeof seed>>;

function asAdmin(s: Seed) {
  return t.withIdentity({ subject: `${s.userId}|${s.authSessionId}` });
}

const BASE_SETTINGS = {
  enabled: true,
  instructions: "We sell a CRM for bakeries.",
  quickActions: [
    { id: "pricing", label: "Pricing?", action: "message" as const, message: "How much is it?" },
    { id: "contact", label: "Talk to sales", action: "contact" as const },
    { id: "book", label: "Book a demo", action: "booking" as const },
  ],
  leadCaptureEnabled: true,
  bookingUrl: "https://cal.com/acme/demo",
  privacyPolicyUrl: "https://acme.example/privacy",
};

describe("visitor agent settings", () => {
  it("saves the settings and shows the widget everything but the instructions", async () => {
    const s = await seed();
    await asAdmin(s).mutation(api.visitorAgent.updateSettings, {
      workspaceId: s.workspaceId,
      ...BASE_SETTINGS,
    });

    const stored = await asAdmin(s).query(api.visitorAgent.getSettings, {
      workspaceId: s.workspaceId,
    });
    expect(stored.instructions).toBe("We sell a CRM for bakeries.");
    expect(stored.quickActions).toHaveLength(3);

    const published = await t.query(api.visitorAgent.getPublicSettings, {
      workspaceId: s.workspaceId,
    });
    expect(published).toEqual({
      enabled: true,
      quickActions: BASE_SETTINGS.quickActions,
      leadCaptureEnabled: true,
      bookingUrl: "https://cal.com/acme/demo",
      privacyPolicyUrl: "https://acme.example/privacy",
      companyName: "Acme",
      linkHosts: ["cal.com", "acme.example"],
    });
    expect("instructions" in published).toBe(false);
  });

  it("publishes nothing while the agent is off", async () => {
    const s = await seed();
    await asAdmin(s).mutation(api.visitorAgent.updateSettings, {
      workspaceId: s.workspaceId,
      ...BASE_SETTINGS,
      enabled: false,
    });
    const published = await t.query(api.visitorAgent.getPublicSettings, {
      workspaceId: s.workspaceId,
    });
    expect(published).toMatchObject({ enabled: false, quickActions: [], bookingUrl: null });
  });

  it("refuses a booking link that is not https, and a booking action without a link", async () => {
    const s = await seed();
    await expect(
      asAdmin(s).mutation(api.visitorAgent.updateSettings, {
        workspaceId: s.workspaceId,
        ...BASE_SETTINGS,
        bookingUrl: "http://cal.com/acme",
      })
    ).rejects.toThrow(/https/);
    await expect(
      asAdmin(s).mutation(api.visitorAgent.updateSettings, {
        workspaceId: s.workspaceId,
        ...BASE_SETTINGS,
        bookingUrl: null,
      })
    ).rejects.toThrow(/booking link/);
  });

  it("caps the quick actions", async () => {
    const s = await seed();
    const action = { id: "q", label: "Question", action: "message" as const };
    await expect(
      asAdmin(s).mutation(api.visitorAgent.updateSettings, {
        workspaceId: s.workspaceId,
        ...BASE_SETTINGS,
        quickActions: [action, action, action, action, action],
      })
    ).rejects.toThrow(/Up to 4/);
  });

  it("is reserved to the workspace's admins", async () => {
    const s = await seed();
    await expect(
      t.mutation(api.visitorAgent.updateSettings, { workspaceId: s.workspaceId, ...BASE_SETTINGS })
    ).rejects.toThrow();
  });
});

describe("lead capture", () => {
  async function enable(s: Seed, overrides: Partial<typeof BASE_SETTINGS> = {}) {
    await asAdmin(s).mutation(api.visitorAgent.updateSettings, {
      workspaceId: s.workspaceId,
      ...BASE_SETTINGS,
      ...overrides,
    });
  }

  it("stores the lead, records it in the conversation and opens it for the team", async () => {
    const s = await seed();
    await enable(s);
    const leadId = await t.mutation(api.visitorAgent.submitLead, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: " Jane@Example.com ",
      name: "Jane",
      need: "A CRM for my 3 bakeries",
    });

    const state = await t.run(async (ctx) => ({
      lead: await ctx.db.get(leadId),
      conversation: await ctx.db.get(s.conversationId),
      messages: await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .collect(),
    }));
    expect(state.lead).toMatchObject({
      email: "jane@example.com",
      name: "Jane",
      need: "A CRM for my 3 bakeries",
      workspaceId: s.workspaceId,
    });
    expect(state.conversation?.unreadByAgent).toBe(1);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({
      senderType: "bot",
      senderId: LEAD_MESSAGE_SENDER_ID,
    });
    expect(state.messages[0].content).toContain("jane@example.com");
    expect(state.messages[0].content).toContain("A CRM for my 3 bakeries");
  });

  it("announces the visitor's address and the reopening to the webhooks", async () => {
    const s = await seed();
    await enable(s);
    await t.run(async (ctx) => ctx.db.patch(s.conversationId, { status: "closed" }));
    await t.mutation(api.visitorAgent.submitLead, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "A CRM for my 3 bakeries",
    });
    const events = await t.run(async (ctx) =>
      ctx.db
        .query("webhookEvents")
        .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", s.workspaceId))
        .collect()
    );
    expect(events.map((event) => event.type)).toEqual([
      "contact.identified",
      "conversation.status_changed",
      "lead.captured",
    ]);
    expect(JSON.parse(events[0].data).object).toMatchObject({
      id: s.visitorId,
      email: "jane@example.com",
    });
    expect(JSON.parse(events[1].data)).toMatchObject({
      object: { id: s.conversationId, status: "open" },
      previous: { status: "closed" },
    });

    // Sent again later with other values: the visitor is known and the conversation open, only
    // the lead is announced again (lead.captured, same lead id)
    await t.run(async (ctx) => {
      const lead = await ctx.db
        .query("visitorLeads")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .unique();
      await ctx.db.patch(lead!._id, { updatedAt: Date.now() - 60_000 });
    });
    await t.mutation(api.visitorAgent.submitLead, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "Second need",
    });
    const after = await t.run(async (ctx) =>
      ctx.db
        .query("webhookEvents")
        .withIndex("by_workspace_and_created_at", (q) => q.eq("workspaceId", s.workspaceId))
        .collect()
    );
    expect(after.map((event) => event.type)).toEqual([...events.map((e) => e.type), "lead.captured"]);
  });

  it("keeps one lead per conversation, updated when sent again", async () => {
    const s = await seed();
    await enable(s);
    const args = {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "First need",
    };
    const first = await t.mutation(api.visitorAgent.submitLead, args);
    // Sent again right away: ignored
    await t.mutation(api.visitorAgent.submitLead, { ...args, need: "Double click" });
    expect((await t.run(async (ctx) => await ctx.db.get(first)))?.need).toBe("First need");

    await t.run(async (ctx) => ctx.db.patch(first, { updatedAt: Date.now() - 60_000 }));
    const second = await t.mutation(api.visitorAgent.submitLead, { ...args, need: "Second need" });
    expect(second).toBe(first);
    const lead = await t.run(async (ctx) => await ctx.db.get(first));
    expect(lead?.need).toBe("Second need");
    const leadMessages = await t.run(async (ctx) =>
      (
        await ctx.db
          .query("messages")
          .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
          .collect()
      ).filter((message) => message.senderId === LEAD_MESSAGE_SENDER_ID)
    );
    expect(leadMessages).toHaveLength(2);
  });

  it("refuses an invalid email, a turned off form, and another visitor's session", async () => {
    const s = await seed();
    await enable(s);
    const args = {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "Need",
    };
    await expect(
      t.mutation(api.visitorAgent.submitLead, { ...args, email: "not-an-email" })
    ).rejects.toThrow(/email/i);
    await expect(
      t.mutation(api.visitorAgent.submitLead, { ...args, sessionToken: "wst_unknown" })
    ).rejects.toThrow();

    await enable(s, { leadCaptureEnabled: false, quickActions: [] });
    await expect(t.mutation(api.visitorAgent.submitLead, args)).rejects.toThrow(/turned off/);
  });

  it("notes a click on the booking link on the lead", async () => {
    const s = await seed();
    await enable(s);
    const leadId = await t.mutation(api.visitorAgent.submitLead, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "Need",
    });
    await t.mutation(api.visitorAgent.recordBookingClick, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    });
    const lead = await t.run(async (ctx) => await ctx.db.get(leadId));
    expect(lead?.bookingClickedAt).toBeTypeOf("number");
  });
});

describe("runtime context of the AI agent", () => {
  it("marks a visitor not identified by the customer's app as a prospect", async () => {
    const s = await seed();
    const access = await t.query(internal.aiAgent.authorizeConversationAccess, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    });
    expect(access.isProspect).toBe(true);

    await t.run(async (ctx) => ctx.db.patch(s.visitorId, { externalUserId: "user_42" }));
    const identified = await t.query(internal.aiAgent.authorizeConversationAccess, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
    });
    expect(identified.isProspect).toBe(false);
  });

  it("gives the runtime the visitor agent settings only when it is on", async () => {
    const s = await seed();
    const off = await t.query(internal.aiAgent.getRuntimeSettingsForWorkspace, {
      workspaceId: s.workspaceId,
    });
    expect(off.visitorAgent).toBeNull();

    await asAdmin(s).mutation(api.visitorAgent.updateSettings, {
      workspaceId: s.workspaceId,
      ...BASE_SETTINGS,
    });
    const on = await t.query(internal.aiAgent.getRuntimeSettingsForWorkspace, {
      workspaceId: s.workspaceId,
    });
    expect(on.visitorAgent).toEqual({
      enabled: true,
      instructions: "We sell a CRM for bakeries.",
      leadCaptureEnabled: true,
      hasBookingUrl: true,
      workspaceName: "Acme",
    });
  });
});

describe("visitor leads, export and deletion", () => {
  it("exports the visitor's leads and deletes them with the visitor", async () => {
    const s = await seed();
    await asAdmin(s).mutation(api.visitorAgent.updateSettings, {
      workspaceId: s.workspaceId,
      ...BASE_SETTINGS,
    });
    await t.mutation(api.visitorAgent.submitLead, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "Need",
    });
    const exported = await asAdmin(s).query(api.privacy.exportVisitorData, {
      visitorId: s.visitorId,
    });
    expect(exported.leads).toMatchObject([{ email: "jane@example.com", need: "Need" }]);

    await asAdmin(s).mutation(api.privacy.deleteVisitorData, { visitorId: s.visitorId });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const leads = await t.run(async (ctx) => await ctx.db.query("visitorLeads").collect());
    expect(leads).toHaveLength(0);
  });

  async function submit(s: Seed) {
    await asAdmin(s).mutation(api.visitorAgent.updateSettings, {
      workspaceId: s.workspaceId,
      ...BASE_SETTINGS,
    });
    return await t.mutation(api.visitorAgent.submitLead, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@example.com",
      need: "Need",
    });
  }

  it("keeps the email on the anonymous visitor, without merging it", async () => {
    const s = await seed();
    const other = await t.run(async (ctx) =>
      ctx.db.insert("visitors", {
        sessionId: "session_other",
        workspaceId: s.workspaceId,
        email: "jane@example.com",
        createdAt: Date.now(),
      })
    );
    await submit(s);
    const state = await t.run(async (ctx) => ({
      visitor: await ctx.db.get(s.visitorId),
      other: await ctx.db.get(other),
      conversation: await ctx.db.get(s.conversationId),
    }));
    expect(state.visitor?.email).toBe("jane@example.com");
    expect(state.other).not.toBeNull();
    expect(state.conversation?.visitorId).toBe(s.visitorId);
  });

  it("refuses a lead from a visitor the customer's app identified", async () => {
    const s = await seed();
    await t.run(async (ctx) => ctx.db.patch(s.visitorId, { externalUserId: "user_42" }));
    await expect(submit(s)).rejects.toThrow(/visitors only/);
  });

  it("lead, then identify, then deletion: the lead follows the visitor and is deleted", async () => {
    const s = await seed();
    const canonicalId = await t.run(async (ctx) =>
      ctx.db.insert("visitors", {
        sessionId: "session_known",
        workspaceId: s.workspaceId,
        email: "jane@work.example",
        createdAt: Date.now(),
      })
    );
    const leadId = await submit(s);
    // The visitor then gives the email of an existing contact
    await t.mutation(api.visitors.identify, {
      visitorId: s.visitorId,
      sessionToken: s.sessionToken,
      email: "jane@work.example",
    });
    // Wherever the conversation now is, the lead is with it
    const owner = await t.run(async (ctx) => (await ctx.db.get(s.conversationId))?.visitorId);
    const lead = await t.run(async (ctx) => await ctx.db.get(leadId));
    expect(lead?.visitorId).toBe(owner);
    expect([s.visitorId, canonicalId]).toContain(owner);

    const exported = await asAdmin(s).query(api.privacy.exportVisitorData, {
      visitorId: owner!,
    });
    expect(exported.leads).toHaveLength(1);
    await asAdmin(s).mutation(api.privacy.deleteVisitorData, { visitorId: owner! });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run(async (ctx) => await ctx.db.query("visitorLeads").collect())).toHaveLength(
      0
    );
  });

  it("moves the leads to the target of a visitor merge", async () => {
    const s = await seed();
    const leadId = await submit(s);
    const targetId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("visitors", {
        sessionId: "session_target",
        workspaceId: s.workspaceId,
        createdAt: Date.now(),
      });
      await reassignVisitorLinksBeforeDeletion(ctx, {
        workspaceId: s.workspaceId,
        sourceVisitorId: s.visitorId,
        targetVisitorId: id,
        now: Date.now(),
      });
      return id;
    });
    const lead = await t.run(async (ctx) => await ctx.db.get(leadId));
    expect(lead?.visitorId).toBe(targetId);
  });

  it("deletes the leads with the workspace, even when their visitor is gone", async () => {
    const s = await seed();
    await submit(s);
    // A lead left behind by a visitor deleted without it
    await t.run(async (ctx) => {
      const ghost = await ctx.db.insert("visitors", {
        sessionId: "session_ghost",
        workspaceId: s.workspaceId,
        createdAt: Date.now(),
      });
      await ctx.db.insert("visitorLeads", {
        workspaceId: s.workspaceId,
        visitorId: ghost,
        conversationId: s.conversationId,
        email: "ghost@example.com",
        need: "Need",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      await ctx.db.delete(ghost);
    });
    await t.run(async (ctx) => {
      await startDataDeletion(ctx, {
        scope: "workspace",
        workspaceId: s.workspaceId,
        reason: "workspace_request",
      });
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run(async (ctx) => await ctx.db.query("visitorLeads").collect())).toHaveLength(
      0
    );
  });

  it("deletes the leads of a conversation deleted without its visitor", async () => {
    const s = await seed();
    await submit(s);
    // Another visitor took the conversation: deleting the first visitor leaves it, the
    // conversation's own cleanup removes the lead when the conversation goes
    await t.run(async (ctx) => {
      const other = await ctx.db.insert("visitors", {
        sessionId: "session_other",
        workspaceId: s.workspaceId,
        createdAt: Date.now(),
      });
      await ctx.db.patch(s.conversationId, { visitorId: other });
      await startDataDeletion(ctx, {
        scope: "visitor",
        workspaceId: s.workspaceId,
        visitorId: other,
        reason: "visitor_request",
      });
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => ({
      conversation: await ctx.db.get(s.conversationId),
      leads: await ctx.db.query("visitorLeads").collect(),
    }));
    expect(left.conversation).toBeNull();
    expect(left.leads).toHaveLength(0);
  });
});
