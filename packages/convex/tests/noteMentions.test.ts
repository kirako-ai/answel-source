import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Mentions of teammates in internal notes, with their notification (#187). */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  // Scheduled notifications stay queued, so each test can inspect them
  vi.useFakeTimers();
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions"> };

async function addMember(
  workspaceId: Id<"workspaces">,
  email: string,
  role: "admin" | "agent",
  name?: string
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { email, name, workspaceId, role, createdAt: now });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    await ctx.db.insert("pushTokens", {
      userId,
      token: `ExponentPushToken[${email}]`,
      platform: "ios",
      notificationsEnabled: true,
      createdAt: now,
      updatedAt: now,
    });
    return { userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      createdAt: now,
    });
    await ctx.db.insert("widgetSessions", {
      token: "wst_visitor",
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
    const ticketId = await ctx.db.insert("tickets", {
      workspaceId,
      visitorId,
      subject: "Invoice is wrong",
      status: "submitted",
      priority: "normal",
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, otherWorkspaceId, visitorId, conversationId, ticketId };
  });
  const alice = await addMember(ids.workspaceId, "alice@example.com", "admin", "Alice Martin");
  const bob = await addMember(ids.workspaceId, "bob@example.com", "agent", "Bob");
  const carol = await addMember(ids.workspaceId, "carol@example.com", "agent", "Carol");
  const mallory = await addMember(ids.otherWorkspaceId, "mallory@example.com", "admin", "Mallory");
  return { ...ids, alice, bob, carol, mallory };
}

async function scheduledJobs(name: string) {
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return scheduled.filter((job) => job.name.includes(name));
}

async function addConversationNote(
  s: Awaited<ReturnType<typeof seed>>,
  author: Member,
  content: string,
  mentionedUserIds: Id<"users">[]
) {
  return await as(author).mutation(api.conversationNotes.add, {
    conversationId: s.conversationId,
    content,
    mentionedUserIds,
  });
}

describe("mentions in conversation notes", () => {
  it("stores the mentioned members and shows them with their name", async () => {
    const s = await seed();
    const noteId = await addConversationNote(s, s.alice, "@Bob can you check the refund?", [
      s.bob.userId,
      s.bob.userId,
    ]);

    const stored = await t.run((ctx) => ctx.db.get(noteId));
    expect(stored?.mentionedUserIds).toEqual([s.bob.userId]);
    expect(stored?.content).toBe("@Bob can you check the refund?");

    const notes = await as(s.carol).query(api.conversationNotes.list, {
      conversationId: s.conversationId,
    });
    expect(notes[0]?.mentions).toEqual([{ userId: s.bob.userId, name: "Bob" }]);
  });

  it("refuses a mention of someone outside the workspace and keeps nothing", async () => {
    const s = await seed();
    await expect(
      addConversationNote(s, s.alice, "@Mallory look", [s.bob.userId, s.mallory.userId])
    ).rejects.toThrow(/not a member of this workspace/);

    const notes = await as(s.alice).query(api.conversationNotes.list, {
      conversationId: s.conversationId,
    });
    expect(notes).toEqual([]);
    expect(await scheduledJobs("notifyMention")).toHaveLength(0);
  });

  it("notifies the mentioned members only, never the author", async () => {
    const s = await seed();
    const noteId = await addConversationNote(s, s.alice, "@Bob @Alice Martin see this", [
      s.bob.userId,
      s.alice.userId,
    ]);

    const jobs = await scheduledJobs("notifyMention");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.args[0]).toMatchObject({
      workspaceId: s.workspaceId,
      actorUserId: s.alice.userId,
      recipientUserIds: [s.bob.userId],
      sourceKey: noteId,
      conversationId: s.conversationId,
    });
  });

  it("schedules nothing for a note without a mention, or one that only mentions its author", async () => {
    const s = await seed();
    await addConversationNote(s, s.alice, "Just a note", []);
    await addConversationNote(s, s.alice, "@Alice Martin reminder", [s.alice.userId]);
    expect(await scheduledJobs("notifyMention")).toHaveLength(0);
  });

  it("is impossible in a reply the visitor can read", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.messages.send, {
        conversationId: s.conversationId,
        senderId: s.alice.userId,
        senderType: "agent",
        content: "@Bob hello",
        // @ts-expect-error replies have no mentions: the server refuses the field
        mentionedUserIds: [s.bob.userId],
      })
    ).rejects.toThrow();

    const messages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .collect()
    );
    expect(messages).toHaveLength(0);
    expect(await scheduledJobs("notifyMention")).toHaveLength(0);
  });
});

describe("mentions in ticket notes", () => {
  it("stores them on an internal note and shows them to members", async () => {
    const s = await seed();
    const commentId = await as(s.alice).mutation(api.tickets.addComment, {
      ticketId: s.ticketId,
      content: "@Carol please follow up",
      isInternal: true,
      mentionedUserIds: [s.carol.userId],
    });

    const stored = await t.run((ctx) => ctx.db.get(commentId));
    expect(stored?.mentionedUserIds).toEqual([s.carol.userId]);

    const view = await as(s.bob).query(api.tickets.getForAdminView, { id: s.ticketId });
    expect(view.ticket?.comments[0]?.mentions).toEqual([{ userId: s.carol.userId, name: "Carol" }]);

    const jobs = await scheduledJobs("notifyMention");
    expect(jobs[0]?.args[0]).toMatchObject({
      recipientUserIds: [s.carol.userId],
      sourceKey: commentId,
      ticketId: s.ticketId,
    });

    const visitorComments = await t.query(api.tickets.getComments, {
      ticketId: s.ticketId,
      visitorId: s.visitorId,
      sessionToken: "wst_visitor",
    });
    expect(JSON.stringify(visitorComments)).not.toContain("follow up");
  });

  it("refuses them on a public reply and from a visitor", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.tickets.addComment, {
        ticketId: s.ticketId,
        content: "@Carol hello",
        isInternal: false,
        mentionedUserIds: [s.carol.userId],
      })
    ).rejects.toThrow(/only allowed in internal notes/);

    await expect(
      t.mutation(api.tickets.addComment, {
        ticketId: s.ticketId,
        visitorId: s.visitorId,
        sessionToken: "wst_visitor",
        content: "@Carol hello",
        isInternal: true,
        mentionedUserIds: [s.carol.userId],
      })
    ).rejects.toThrow(/only allowed in internal notes/);

    const comments = await t.run((ctx) =>
      ctx.db
        .query("ticketComments")
        .withIndex("by_ticket", (q) => q.eq("ticketId", s.ticketId))
        .collect()
    );
    expect(comments).toHaveLength(0);
  });

  it("refuses a member of another workspace", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.tickets.addComment, {
        ticketId: s.ticketId,
        content: "@Mallory",
        isInternal: true,
        mentionedUserIds: [s.mallory.userId],
      })
    ).rejects.toThrow(/not a member of this workspace/);
  });
});

describe("mention notifications", () => {
  async function notify(s: Awaited<ReturnType<typeof seed>>, recipients: Id<"users">[]) {
    await t.mutation(internal.notifications.notifyMention, {
      workspaceId: s.workspaceId,
      actorUserId: s.alice.userId,
      recipientUserIds: recipients,
      sourceKey: "note_1",
      content: "@Bob @Carol the refund is approved",
      conversationId: s.conversationId,
    });
  }

  async function routeScheduledPush() {
    const [routeJob] = await scheduledJobs("routeEvent");
    expect(routeJob).toBeDefined();
    await t.mutation(internal.notifications.routeEvent, routeJob!.args[0]);
  }

  async function deliveries() {
    return await t.run(async (ctx) => {
      const suppressed = await ctx.db.query("notificationDeliveries").collect();
      const scheduled = await ctx.db.query("notificationDedupeKeys").collect();
      return { suppressed, scheduled };
    });
  }

  it("sends a push and an e-mail with a link to each mentioned member", async () => {
    const s = await seed();
    await notify(s, [s.bob.userId, s.carol.userId, s.alice.userId]);

    const [routeJob] = await scheduledJobs("routeEvent");
    expect(routeJob?.args[0]).toMatchObject({
      eventType: "mention",
      audience: "agent",
      actorUserId: s.alice.userId,
      recipientUserIds: [s.bob.userId, s.carol.userId],
      title: "Alice Martin mentioned you",
      data: { type: "mention", conversationId: s.conversationId },
      eventKey: "mention:note_1",
    });

    const emails = await scheduledJobs("sendNotificationEmail");
    expect(emails.map((job) => (job.args[0] as { to: string }).to).sort()).toEqual([
      "bob@example.com",
      "carol@example.com",
    ]);
    expect((emails[0]?.args[0] as { subject: string }).subject).toBe("Alice Martin mentioned you");

    await routeScheduledPush();
    const { scheduled } = await deliveries();
    expect(scheduled.map((row) => row.userId).sort()).toEqual(
      [s.bob.userId, s.carol.userId].sort()
    );
  });

  it("respects each member's mention settings, per channel", async () => {
    const s = await seed();
    // Bob turns off mention e-mails, Carol mention pushes
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceId,
      mentionEmail: false,
    });
    await as(s.carol).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceId,
      mentionPush: false,
    });

    await notify(s, [s.bob.userId, s.carol.userId]);

    const emails = await scheduledJobs("sendNotificationEmail");
    expect(emails.map((job) => (job.args[0] as { to: string }).to)).toEqual(["carol@example.com"]);

    await routeScheduledPush();
    const { scheduled, suppressed } = await deliveries();
    expect(scheduled.map((row) => row.userId)).toEqual([s.bob.userId]);
    expect(suppressed).toEqual([
      expect.objectContaining({ userId: s.carol.userId, reason: "preference_muted" }),
    ]);
  });

  it("follows the workspace defaults and muting", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.notificationSettings.updateWorkspaceDefaults, {
      workspaceId: s.workspaceId,
      mentionEmail: false,
    });
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceId,
      muted: true,
    });

    await notify(s, [s.bob.userId, s.carol.userId]);

    expect(await scheduledJobs("sendNotificationEmail")).toHaveLength(0);
    await routeScheduledPush();
    const { scheduled } = await deliveries();
    expect(scheduled.map((row) => row.userId)).toEqual([s.carol.userId]);
  });
  it("sends no e-mail to a member who muted all notifications", async () => {
    const s = await seed();
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceId,
      muted: true,
    });

    await notify(s, [s.bob.userId, s.carol.userId]);

    const emails = await scheduledJobs("sendNotificationEmail");
    expect(emails.map((job) => (job.args[0] as { to: string }).to)).toEqual(["carol@example.com"]);
  });
});

describe("mention notification settings", () => {
  it("are on by default and saved apart from new visitor messages", async () => {
    const s = await seed();
    const before = await as(s.bob).query(api.notificationSettings.getMyPreferences, {
      workspaceId: s.workspaceId,
    });
    expect(before?.effective).toMatchObject({ mentionEmail: true, mentionPush: true });

    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceId,
      newVisitorMessageEmail: false,
    });
    await as(s.bob).mutation(api.notificationSettings.updateMyPreferences, {
      workspaceId: s.workspaceId,
      mentionPush: false,
    });

    const after = await as(s.bob).query(api.notificationSettings.getMyPreferences, {
      workspaceId: s.workspaceId,
    });
    expect(after?.effective).toEqual({
      newVisitorMessageEmail: false,
      newVisitorMessagePush: true,
      mentionEmail: true,
      mentionPush: false,
      assignmentEmail: true,
      assignmentPush: true,
    });
    expect(after?.overrides).toMatchObject({ mentionEmail: null, mentionPush: false });
  });
});
