import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/**
 * Member e-mail notifications (#390):
 * - Assignment e-mail channel for conversations and tickets, respecting preferences and never
 *   notifying the assigner
 * - Recipients resolved from `workspaceMembers`, never from `users.by_workspace`
 * - Every notification e-mail recorded in `notificationDeliveries` (delivered / failed + error)
 */

const modules = import.meta.glob("../convex/**/*.ts");

const ENV_KEYS = [
  "STRIPE_SECRET_KEY",
  "RESEND_API_KEY",
  "ANSWEL_WEB_APP_URL",
  "NEXT_PUBLIC_ANSWEL_WEB_APP_URL",
] as const;

let t: ReturnType<typeof convexTest>;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  vi.useFakeTimers();
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.ANSWEL_WEB_APP_URL;
  delete process.env.NEXT_PUBLIC_ANSWEL_WEB_APP_URL;
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previousEnv[key];
    }
  }
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions">; email: string };

async function addUser(args: {
  email: string;
  name: string;
  activeWorkspaceId: Id<"workspaces">;
  memberOf: Array<{ workspaceId: Id<"workspaces">; role: "owner" | "admin" | "agent" | "viewer" }>;
  withPushToken?: boolean;
}): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: args.email,
      name: args.name,
      workspaceId: args.activeWorkspaceId,
      role: "admin",
      createdAt: now,
    });
    for (const membership of args.memberOf) {
      await ctx.db.insert("workspaceMembers", {
        userId,
        workspaceId: membership.workspaceId,
        role: membership.role,
        createdAt: now,
      });
    }
    if (args.withPushToken) {
      await ctx.db.insert("pushTokens", {
        userId,
        token: `ExponentPushToken[${args.email}]`,
        platform: "ios",
        notificationsEnabled: true,
        createdAt: now,
        updatedAt: now,
      });
    }
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { userId, sessionId, email: args.email };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function seedTwoWorkspaces() {
  const base = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceA = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const workspaceB = await ctx.db.insert("workspaces", { name: "Kirako", createdAt: now });
    const subscriptionA = await startWorkspaceTrial(ctx, workspaceA, now);
    await startWorkspaceTrial(ctx, workspaceB, now);

    const visitorId = await ctx.db.insert("visitors", {
      workspaceId: workspaceA,
      sessionId: "visitor-session-1",
      name: "Sarah Connor",
      email: "sarah@example.com",
      createdAt: now,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId: workspaceA,
      visitorId,
      status: "open",
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
    });
    const messageId = await ctx.db.insert("messages", {
      conversationId,
      senderType: "visitor",
      senderId: visitorId,
      content: "Could you check our invoice?",
      channel: "chat",
      createdAt: now,
    });
    const ticketId = await ctx.db.insert("tickets", {
      workspaceId: workspaceA,
      visitorId,
      subject: "Broken SSO login",
      status: "submitted",
      priority: "normal",
      createdAt: now,
      updatedAt: now,
    });

    return {
      workspaceA,
      workspaceB,
      subscriptionA,
      visitorId,
      conversationId,
      messageId,
      ticketId,
    };
  });

  // Alice is active in workspace A and a member of A
  const alice = await addUser({
    email: "alice@example.com",
    name: "Alice Martin",
    activeWorkspaceId: base.workspaceA,
    memberOf: [{ workspaceId: base.workspaceA, role: "admin" }],
    withPushToken: true,
  });
  // Bob is a member of A & B, but his active workspace is B
  const bob = await addUser({
    email: "bob@example.com",
    name: "Bob Dupont",
    activeWorkspaceId: base.workspaceB,
    memberOf: [
      { workspaceId: base.workspaceA, role: "agent" },
      { workspaceId: base.workspaceB, role: "admin" },
    ],
    withPushToken: true,
  });
  // Eve's active workspace points to A, but she is NOT a member of A
  const eve = await addUser({
    email: "eve@example.com",
    name: "Eve Outsider",
    activeWorkspaceId: base.workspaceA,
    memberOf: [{ workspaceId: base.workspaceB, role: "admin" }],
    withPushToken: true,
  });

  return { ...base, alice, bob, eve };
}

async function scheduledJobs(nameFragment: string) {
  const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return jobs.filter((job) => job.name.includes(nameFragment));
}

function stubResendSuccess() {
  process.env.RESEND_API_KEY = "re_test_key";
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.includes("resend.com")) {
      return new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ data: [{ status: "ok", id: "push_123" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
  return fetchMock;
}

function stubResendFailure(message = "Domain not verified") {
  process.env.RESEND_API_KEY = "re_test_key";
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.includes("resend.com")) {
      return new Response(
        JSON.stringify({ statusCode: 403, name: "validation_error", message }),
        {
          status: 403,
          headers: { "content-type": "application/json" },
        }
      );
    }
    return new Response(JSON.stringify({ data: [{ status: "ok", id: "push_123" }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
  return fetchMock;
}

describe("assignment e-mail notifications", () => {
  it("e-mails the assignee (not the assigner) on conversation assignment with Console layout and app.answel.com link", async () => {
    const s = await seedTwoWorkspaces();

    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });

    const emailJobs = await scheduledJobs("sendNotificationEmail");
    expect(emailJobs).toHaveLength(1);
    const payload = emailJobs[0]!.args[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
      delivery: {
        workspaceId: Id<"workspaces">;
        eventKey: string;
        dedupeKey: string;
        recipientType: "agent" | "visitor";
        userId: Id<"users">;
      };
    };

    expect(payload.to).toBe("bob@example.com");
    expect(payload.subject).toBe("Alice Martin assigned a conversation to you");
    // Direction A "Console" dark layout + latest message preview + button to app.answel.com
    const expectedConversationUrl = `https://app.answel.com/inbox?conversationId=${encodeURIComponent(
      s.conversationId
    )}`;
    expect(payload.html).toContain('bgcolor="#050506"');
    expect(payload.html).toContain("Could you check our invoice?");
    expect(payload.html).toContain(expectedConversationUrl);
    expect(payload.text).toContain(`Open the conversation: ${expectedConversationUrl}`);
    expect(payload.delivery).toEqual({
      workspaceId: s.workspaceA,
      eventKey: `assignment:${s.conversationId}:${s.bob.userId}`,
      dedupeKey: `assignment:${s.conversationId}:${s.bob.userId}:agent:${s.bob.userId}:email`,
      recipientType: "agent",
      userId: s.bob.userId,
    });
  });

  it("never notifies the member who assigns a conversation or ticket to themselves", async () => {
    const s = await seedTwoWorkspaces();

    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.alice.userId,
      actorUserId: s.alice.userId,
    });
    await t.mutation(internal.notifications.notifyTicketAssigned, {
      ticketId: s.ticketId,
      assigneeId: s.alice.userId,
      actorUserId: s.alice.userId,
    });
    await as(s.alice).mutation(api.tickets.update, {
      id: s.ticketId,
      assigneeId: s.alice.userId,
    });

    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(0);
    expect(await scheduledJobs("routeEvent")).toHaveLength(0);
    expect(await scheduledJobs("notifyTicketAssigned")).toHaveLength(0);
  });

  it("e-mails the assignee (not the assigner) on ticket assignment with a link to the ticket", async () => {
    const s = await seedTwoWorkspaces();

    await t.mutation(internal.notifications.notifyTicketAssigned, {
      ticketId: s.ticketId,
      assigneeId: s.bob.userId,
      actorUserId: s.alice.userId,
    });

    const emailJobs = await scheduledJobs("sendNotificationEmail");
    expect(emailJobs).toHaveLength(1);
    const payload = emailJobs[0]!.args[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
      delivery: { eventKey: string; dedupeKey: string; userId: Id<"users"> };
    };

    expect(payload.to).toBe("bob@example.com");
    expect(payload.subject).toBe("Ticket assigned: Broken SSO login");
    expect(payload.html).toContain('bgcolor="#050506"');
    expect(payload.html).toContain(`https://app.answel.com/tickets/${s.ticketId}`);
    expect(payload.text).toContain(`Open the ticket: https://app.answel.com/tickets/${s.ticketId}`);
    expect(payload.delivery).toMatchObject({
      eventKey: `ticket_assigned:${s.ticketId}:${s.bob.userId}`,
      dedupeKey: `ticket_assigned:${s.ticketId}:${s.bob.userId}:agent:${s.bob.userId}:email`,
      userId: s.bob.userId,
    });
  });

  it("respects member assignment preferences, workspace defaults, and muting per channel", async () => {
    const s = await seedTwoWorkspaces();

    // Defaults are on
    const initialPrefs = await as(s.bob).query(api.notificationSettings.getMyPreferences, {
      workspaceId: s.workspaceA,
    });
    expect(initialPrefs?.effective).toMatchObject({
      assignmentEmail: true,
      assignmentPush: true,
    });

    // Member disables assignment e-mail (push stays on)
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceA,
      assignmentEmail: false,
    });
    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });
    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(0);

    // Workspace default disables assignment e-mail, but Bob explicitly enables it
    await as(s.alice).mutation(api.notificationSettings.updateWorkspaceDefaults, {
      workspaceId: s.workspaceA,
      assignmentEmail: false,
      assignmentPush: false,
    });
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceA,
      assignmentEmail: true,
      assignmentPush: false,
    });
    await t.mutation(internal.notifications.notifyTicketAssigned, {
      ticketId: s.ticketId,
      assigneeId: s.bob.userId,
      actorUserId: s.alice.userId,
    });
    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(1);

    // Push for ticket assignment is muted by assignmentPush: false
    const routeJobs = await scheduledJobs("routeEvent");
    const ticketRoute = routeJobs.find(
      (job) => (job.args[0] as { eventType: string }).eventType === "ticket_assigned"
    );
    expect(ticketRoute).toBeDefined();
    await t.mutation(internal.notifications.routeEvent, ticketRoute!.args[0]);
    const pushDeliveries = await t.run((ctx) =>
      ctx.db
        .query("notificationDeliveries")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceA))
        .collect()
    );
    expect(
      pushDeliveries.some(
        (d) =>
          d.channel === "push" &&
          d.userId === s.bob.userId &&
          d.status === "suppressed" &&
          d.reason === "preference_muted"
      )
    ).toBe(true);

    // Muting all notifications turns off assignment e-mail even when assignmentEmail is true
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceA,
      muted: true,
    });
    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });
    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(1);
  });

  it("sends no assignment e-mail when the workspace is read-only", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    const s = await seedTwoWorkspaces();
    await t.run(async (ctx) => {
      await ctx.db.patch(s.subscriptionA, {
        status: "trial_expired",
        trialEndsAt: Date.now() - 1000,
        readOnlySince: Date.now() - 1000,
      });
    });

    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });

    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(0);
  });
});

describe("membership-based recipient resolution", () => {
  it("resolves new visitor message recipients from workspaceMembers even when a member's active workspace differs", async () => {
    const s = await seedTwoWorkspaces();

    const recipients = await t.query(internal.notifications.getMemberRecipientsForNewVisitorMessage, {
      workspaceId: s.workspaceA,
    });

    // Alice (active in A, member of A) and Bob (active in B, member of A) are included.
    // Eve (active in A, NOT a member of A) is excluded.
    expect([...recipients.emailRecipients].sort()).toEqual([
      "alice@example.com",
      "bob@example.com",
    ]);
    expect(recipients.pushRecipients.map((r) => r.userId).sort()).toEqual(
      [s.alice.userId, s.bob.userId].sort()
    );
    expect(recipients.emailRecipients).not.toContain("eve@example.com");

    const workspaceTokens = await t.query(internal.notifications.getPushTokensForWorkspace, {
      workspaceId: s.workspaceA,
    });
    expect(workspaceTokens.map((entry) => entry.userId).sort()).toEqual(
      [s.alice.userId, s.bob.userId].sort()
    );
  });

  it("routes push notifications via workspaceMembers and rejects non-members whose active workspace matches", async () => {
    const s = await seedTwoWorkspaces();
    stubResendSuccess();

    // Broadcast (no explicit recipientUserIds): should reach Alice and Bob, never Eve
    const broadcast = await t.mutation(internal.notifications.routeEvent, {
      eventType: "new_conversation",
      domain: "chat",
      audience: "agent",
      workspaceId: s.workspaceA,
      actorType: "visitor",
      actorVisitorId: s.visitorId,
      conversationId: s.conversationId,
      title: "New conversation",
      body: "Sarah started a conversation",
      eventKey: "new_conversation:membership-test",
    });
    expect(broadcast.scheduled).toBe(2);
    expect(broadcast.suppressed).toBe(0);

    // Explicit recipients including Bob (active workspace B) and Eve (non-member with active workspace A)
    const explicit = await t.mutation(internal.notifications.routeEvent, {
      eventType: "assignment",
      domain: "chat",
      audience: "agent",
      workspaceId: s.workspaceA,
      actorType: "agent",
      actorUserId: s.alice.userId,
      conversationId: s.conversationId,
      title: "Conversation assigned",
      body: "Assigned",
      recipientUserIds: [s.bob.userId, s.eve.userId],
      eventKey: "assignment:membership-explicit",
    });
    expect(explicit.scheduled).toBe(1);
    expect(explicit.suppressed).toBe(1);

    await t.run(async (ctx) => {
      const deliveries = await ctx.db
        .query("notificationDeliveries")
        .withIndex("by_dedupe_key", (q) =>
          q.eq("dedupeKey", `assignment:membership-explicit:agent:${s.eve.userId}:push`)
        )
        .collect();
      expect(deliveries).toEqual([
        expect.objectContaining({
          userId: s.eve.userId,
          status: "suppressed",
          reason: "recipient_out_of_workspace",
        }),
      ]);

      const bobDedupe = await ctx.db
        .query("notificationDedupeKeys")
        .withIndex("by_dedupe_key", (q) =>
          q.eq("dedupeKey", `assignment:membership-explicit:agent:${s.bob.userId}:push`)
        )
        .first();
      expect(bobDedupe).not.toBeNull();
    });
  });

  it("never sends an assignment e-mail to a non-member whose active workspace matches", async () => {
    const s = await seedTwoWorkspaces();

    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.eve.userId,
      actorUserId: s.alice.userId,
    });

    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(0);
  });
});

describe("notificationDeliveries recording for e-mails", () => {
  it("records delivered email rows for assignment and new visitor message notifications", async () => {
    const s = await seedTwoWorkspaces();
    const fetchMock = stubResendSuccess();

    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });

    await t.mutation(internal.notifications.notifyNewMessage, {
      conversationId: s.conversationId,
      messageContent: "Could you check our invoice?",
      senderType: "visitor",
      messageId: s.messageId,
      senderId: s.visitorId,
      sentAt: Date.now(),
      channel: "chat",
    });

    await t.mutation(internal.notifications.notifyMention, {
      workspaceId: s.workspaceA,
      actorUserId: s.alice.userId,
      recipientUserIds: [s.bob.userId],
      sourceKey: "note_delivery_1",
      content: "@Bob please review",
      conversationId: s.conversationId,
    });

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    expect(fetchMock).toHaveBeenCalled();

    await t.run(async (ctx) => {
      const deliveries = await ctx.db
        .query("notificationDeliveries")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceA))
        .collect();

      const emailDeliveries = deliveries.filter((d) => d.channel === "email");
      // 1 assignment email (Bob) + 2 new visitor message emails (Alice & Bob, never Eve) + 1 mention email (Bob)
      expect(emailDeliveries).toHaveLength(4);

      const assignmentDelivery = emailDeliveries.find(
        (d) => d.eventKey === `assignment:${s.conversationId}:${s.bob.userId}`
      );
      expect(assignmentDelivery).toMatchObject({
        workspaceId: s.workspaceA,
        channel: "email",
        recipientType: "agent",
        userId: s.bob.userId,
        status: "delivered",
      });
      expect(assignmentDelivery?.eventId).toBeDefined();
      expect(assignmentDelivery?.error).toBeUndefined();

      const newMsgDeliveries = emailDeliveries.filter(
        (d) => d.eventKey === `chat_message:${s.messageId}`
      );
      expect(newMsgDeliveries.map((d) => d.userId).sort()).toEqual(
        [s.alice.userId, s.bob.userId].sort()
      );
      for (const row of newMsgDeliveries) {
        expect(row.status).toBe("delivered");
        expect(row.recipientType).toBe("agent");
        expect(row.eventId).toBeDefined();
      }

      const mentionDelivery = emailDeliveries.find(
        (d) => d.eventKey === "mention:note_delivery_1"
      );
      expect(mentionDelivery).toMatchObject({
        workspaceId: s.workspaceA,
        channel: "email",
        recipientType: "agent",
        userId: s.bob.userId,
        status: "delivered",
      });
      expect(mentionDelivery?.eventId).toBeDefined();
    });
  });

  it("records failed email rows with the error when sending fails", async () => {
    const s = await seedTwoWorkspaces();
    stubResendFailure("Domain not verified");

    await t.mutation(internal.notifications.notifyAssignment, {
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    await t.run(async (ctx) => {
      const emailDeliveries = (
        await ctx.db
          .query("notificationDeliveries")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceA))
          .collect()
      ).filter((d) => d.channel === "email");

      expect(emailDeliveries).toHaveLength(1);
      expect(emailDeliveries[0]).toMatchObject({
        workspaceId: s.workspaceA,
        channel: "email",
        recipientType: "agent",
        userId: s.bob.userId,
        status: "failed",
        error: "Domain not verified",
      });
    });
  });

  it("records failed email rows when RESEND_API_KEY is missing", async () => {
    const s = await seedTwoWorkspaces();
    // RESEND_API_KEY is unset in beforeEach

    await t.mutation(internal.notifications.notifyTicketAssigned, {
      ticketId: s.ticketId,
      assigneeId: s.bob.userId,
      actorUserId: s.alice.userId,
    });

    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });

    await t.run(async (ctx) => {
      const emailDeliveries = (
        await ctx.db
          .query("notificationDeliveries")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceA))
          .collect()
      ).filter((d) => d.channel === "email");

      expect(emailDeliveries).toHaveLength(1);
      expect(emailDeliveries[0]).toMatchObject({
        workspaceId: s.workspaceA,
        channel: "email",
        recipientType: "agent",
        userId: s.bob.userId,
        status: "failed",
        error: "Email service not configured",
      });
    });
  });
});
