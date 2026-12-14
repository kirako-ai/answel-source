import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { assignOnAgentReply } from "../convex/lib/conversationAssignment";

/** Conversation assignment (#180), through the real `assign` mutation and inbox query. */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  // Scheduled notifications stay pending, so the tests can read them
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
  role: "admin" | "agent" | "viewer",
  name?: string
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
      name,
      workspaceId,
      role: role === "admin" ? "admin" : "agent",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

async function addConversation(
  workspaceId: Id<"workspaces">,
  visitorId: Id<"visitors">,
  fields: {
    status?: "open" | "closed";
    assignedAgentId?: Id<"users">;
    aiWorkflowState?: "none" | "ai_handled" | "handoff";
    lastMessageAt?: number;
  } = {}
): Promise<Id<"conversations">> {
  return await t.run(async (ctx) => {
    const now = fields.lastMessageAt ?? Date.now();
    return await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: fields.status ?? "open",
      assignedAgentId: fields.assignedAgentId,
      aiWorkflowState: fields.aiWorkflowState ?? "none",
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
    });
  });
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
    return { workspaceId, otherWorkspaceId, visitorId };
  });
  const conversationId = await addConversation(ids.workspaceId, ids.visitorId);
  const alice = await addMember(ids.workspaceId, "alice@example.com", "admin", "Alice");
  const bob = await addMember(ids.workspaceId, "bob@example.com", "agent", "Bob");
  const vera = await addMember(ids.workspaceId, "vera@example.com", "viewer", "Vera");
  const mallory = await addMember(ids.otherWorkspaceId, "mallory@example.com", "admin");
  return { ...ids, conversationId, alice, bob, vera, mallory };
}

async function assignmentNotifications() {
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return scheduled.filter((job) => job.name.includes("notifyAssignment"));
}

async function getConversation(id: Id<"conversations">) {
  return await t.run((ctx) => ctx.db.get(id));
}

describe("conversations.assign", () => {
  it("assigns to a teammate and notifies them", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.bob.userId,
    });

    expect((await getConversation(s.conversationId))?.assignedAgentId).toBe(s.bob.userId);
    const notifications = await assignmentNotifications();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.args[0]).toMatchObject({
      conversationId: s.conversationId,
      assignedAgentId: s.bob.userId,
      actorUserId: s.alice.userId,
    });
  });

  it("does not notify a member who assigns the conversation to themselves", async () => {
    const s = await seed();
    await as(s.bob).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.bob.userId,
    });

    expect((await getConversation(s.conversationId))?.assignedAgentId).toBe(s.bob.userId);
    expect(await assignmentNotifications()).toHaveLength(0);
  });

  it("refuses an assignee outside the conversation's workspace", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.conversations.assign, {
        id: s.conversationId,
        agentId: s.mallory.userId,
      })
    ).rejects.toThrow(/not a member of this workspace/);
    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();
    expect(await assignmentNotifications()).toHaveLength(0);
  });

  it("refuses a read-only member (viewer) as assignee", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.conversations.assign, {
        id: s.conversationId,
        agentId: s.vera.userId,
      })
    ).rejects.toThrow(/read-only member cannot be assigned/);
    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();
    expect(await assignmentNotifications()).toHaveLength(0);
  });

  it("refuses callers without the assign permission or outside the workspace", async () => {
    const s = await seed();
    await expect(
      t.mutation(api.conversations.assign, { id: s.conversationId, agentId: s.bob.userId })
    ).rejects.toThrow(/Authentication required|Not authenticated/);
    await expect(
      as(s.vera).mutation(api.conversations.assign, { id: s.conversationId, agentId: s.bob.userId })
    ).rejects.toThrow(/Permission denied/);
    await expect(
      as(s.mallory).mutation(api.conversations.assign, {
        id: s.conversationId,
        agentId: s.mallory.userId,
      })
    ).rejects.toThrow(/Not a member of this workspace/);
    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();
  });

  it("unassigns with a null or missing agentId, without notifying", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.alice.userId,
    });
    await as(s.alice).mutation(api.conversations.assign, { id: s.conversationId, agentId: null });
    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();

    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.alice.userId,
    });
    await as(s.alice).mutation(api.conversations.assign, { id: s.conversationId });
    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();
    expect(await assignmentNotifications()).toHaveLength(0);
  });

  it("changes nothing and notifies no one when the assignee is unchanged", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.bob.userId,
    });
    const before = await getConversation(s.conversationId);
    // A patch would move updatedAt
    vi.setSystemTime(Date.now() + 60_000);

    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.bob.userId,
    });
    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.bob.userId,
    });

    expect(await getConversation(s.conversationId)).toEqual(before);
    expect(await assignmentNotifications()).toHaveLength(1);
  });

  it("shows the assignee to members, never to the visitor", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.bob.userId,
    });

    const forMember = await as(s.alice).query(api.conversations.get, { id: s.conversationId });
    expect(forMember).toMatchObject({
      assignee: { _id: s.bob.userId, name: "Bob", email: "bob@example.com", image: null },
    });

    const forVisitor = await t.query(api.conversations.get, {
      id: s.conversationId,
      visitorId: s.visitorId,
    });
    expect(forVisitor).not.toHaveProperty("assignee");
  });
});

describe("conversations.listForInbox assignee filter", () => {
  async function seedInbox() {
    const s = await seed();
    const now = Date.now();
    const mineOpen = await addConversation(s.workspaceId, s.visitorId, {
      assignedAgentId: s.alice.userId,
      lastMessageAt: now - 1000,
    });
    const mineClosed = await addConversation(s.workspaceId, s.visitorId, {
      assignedAgentId: s.alice.userId,
      status: "closed",
      lastMessageAt: now - 2000,
    });
    const bobsHandoff = await addConversation(s.workspaceId, s.visitorId, {
      assignedAgentId: s.bob.userId,
      aiWorkflowState: "handoff",
      lastMessageAt: now - 3000,
    });
    const unassignedHandoff = await addConversation(s.workspaceId, s.visitorId, {
      aiWorkflowState: "handoff",
      lastMessageAt: now - 4000,
    });
    // `s.conversationId` is also unassigned and open
    return { ...s, mineOpen, mineClosed, bobsHandoff, unassignedHandoff };
  }

  async function listIds(
    member: Member,
    args: {
      workspaceId: Id<"workspaces">;
      status?: "open" | "closed";
      aiWorkflowState?: "ai_handled" | "handoff";
      assignee?: "me" | "unassigned" | Id<"users">;
    }
  ) {
    const result = await as(member).query(api.conversations.listForInbox, args);
    return result.conversations.map((conversation) => conversation._id).sort();
  }

  it("lists my conversations, the unassigned ones, or a member's", async () => {
    const s = await seedInbox();
    const base = { workspaceId: s.workspaceId };

    expect(await listIds(s.alice, { ...base, assignee: "me" })).toEqual(
      [s.mineOpen, s.mineClosed].sort()
    );
    expect(await listIds(s.bob, { ...base, assignee: "me" })).toEqual([s.bobsHandoff]);
    expect(await listIds(s.alice, { ...base, assignee: "unassigned" })).toEqual(
      [s.conversationId, s.unassignedHandoff].sort()
    );
    expect(await listIds(s.alice, { ...base, assignee: s.bob.userId })).toEqual([s.bobsHandoff]);
    expect(await listIds(s.alice, base)).toHaveLength(5);
  });

  it("combines with the status and AI filters", async () => {
    const s = await seedInbox();
    const base = { workspaceId: s.workspaceId };

    expect(await listIds(s.alice, { ...base, assignee: "me", status: "open" })).toEqual([
      s.mineOpen,
    ]);
    expect(
      await listIds(s.alice, { ...base, assignee: "unassigned", aiWorkflowState: "handoff" })
    ).toEqual([s.unassignedHandoff]);
    expect(
      await listIds(s.bob, {
        ...base,
        assignee: "me",
        aiWorkflowState: "handoff",
        status: "open",
      })
    ).toEqual([s.bobsHandoff]);
  });

  it("returns a summary of each conversation's assignee", async () => {
    const s = await seedInbox();
    const result = await as(s.alice).query(api.conversations.listForInbox, {
      workspaceId: s.workspaceId,
    });
    const byId = new Map(
      result.conversations.map((conversation) => [conversation._id, conversation])
    );

    expect(byId.get(s.bobsHandoff)?.assignee).toEqual({
      _id: s.bob.userId,
      name: "Bob",
      email: "bob@example.com",
      image: null,
    });
    expect(byId.get(s.unassignedHandoff)?.assignee).toBeNull();
  });
});

describe("messages.send sender types", () => {
  it("refuses a team message (legacy \"user\" sender) from a caller who is not signed in", async () => {
    const s = await seed();
    await expect(
      t.mutation(api.messages.send, {
        conversationId: s.conversationId,
        senderId: s.bob.userId,
        senderType: "user",
        content: "Posing as the team",
      })
    ).rejects.toThrow(/Not authenticated/);
  });
});

describe("assignment on first reply", () => {
  it("assigns an unassigned conversation to the member who replies, without notifying", async () => {
    const s = await seed();
    await as(s.bob).mutation(api.messages.send, {
      conversationId: s.conversationId,
      senderId: s.bob.userId,
      senderType: "agent",
      content: "Hi, looking into it",
    });

    expect((await getConversation(s.conversationId))?.assignedAgentId).toBe(s.bob.userId);
    expect(await assignmentNotifications()).toHaveLength(0);
  });

  it("keeps an existing assignee when someone else replies", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversations.assign, {
      id: s.conversationId,
      agentId: s.alice.userId,
    });
    await as(s.bob).mutation(api.messages.send, {
      conversationId: s.conversationId,
      senderId: s.bob.userId,
      senderType: "agent",
      content: "Jumping in",
    });

    expect((await getConversation(s.conversationId))?.assignedAgentId).toBe(s.alice.userId);
  });

  it("never assigns a read-only member (viewer), who cannot reply anyway", async () => {
    const s = await seed();
    await expect(
      as(s.vera).mutation(api.messages.send, {
        conversationId: s.conversationId,
        senderId: s.vera.userId,
        senderType: "agent",
        content: "Hello",
      })
    ).rejects.toThrow(/Permission denied/);

    await t.run(async (ctx) => {
      const conversation = await ctx.db.get(s.conversationId);
      if (!conversation) {
        throw new Error("Conversation missing");
      }
      await assignOnAgentReply(ctx, conversation, s.vera.userId);
    });
    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();
  });

  it("does not assign on an internal note or a visitor message", async () => {
    const s = await seed();
    await as(s.bob).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: "Checking with finance",
    });
    await t.mutation(api.messages.send, {
      conversationId: s.conversationId,
      senderId: s.visitorId,
      senderType: "visitor",
      content: "Any news?",
      visitorId: s.visitorId,
    });

    expect((await getConversation(s.conversationId))?.assignedAgentId).toBeUndefined();
  });
});
