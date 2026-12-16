import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

async function seed(options: { subject?: string } = {}) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_ticket_conv",
      workspaceId,
      name: "Marie",
      email: "marie@example.com",
      createdAt: now,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      subject: options.subject,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      unreadByVisitor: 0,
      unreadByAgent: 0,
    });
    const userId = await ctx.db.insert("users", {
      email: "agent@example.com",
      name: "Agent",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { workspaceId, visitorId, conversationId, userId, sessionId };
  });
}

describe("tickets.convertFromConversation & getByConversation (#448)", () => {
  it("stores custom title, description and priority, and exposes the linked ticket", async () => {
    const s = await seed();
    const asMember = t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });

    expect(
      await asMember.query(api.tickets.getByConversation, { conversationId: s.conversationId })
    ).toBeNull();

    const ticketId = await asMember.mutation(api.tickets.convertFromConversation, {
      conversationId: s.conversationId,
      subject: "Refund invoice #1042",
      description: "Customer was double-charged on March 1.",
      priority: "high",
    });

    const ticket = await asMember.query(api.tickets.get, { id: ticketId });
    expect(ticket).toMatchObject({
      _id: ticketId,
      conversationId: s.conversationId,
      subject: "Refund invoice #1042",
      description: "Customer was double-charged on March 1.",
      priority: "high",
      status: "submitted",
    });
    expect(ticket?.defaultSubject).toBeUndefined();

    const linked = await asMember.query(api.tickets.getByConversation, {
      conversationId: s.conversationId,
    });
    expect(linked).toEqual({
      _id: ticketId,
      subject: "Refund invoice #1042",
      status: "submitted",
      priority: "high",
    });
  });

  it("derives subject and conversation context from messages without leaking internal notes", async () => {
    const s = await seed();
    const asMember = t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("messages", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        senderId: s.visitorId,
        senderType: "visitor",
        content: "Cannot export my CSV report\nIt fails with 500.",
        createdAt: now,
      });
      await ctx.db.insert("messages", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        senderId: s.userId,
        senderType: "agent",
        content: "We are investigating the export error.",
        createdAt: now + 1000,
      });
      await ctx.db.insert("conversationNotes", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        authorId: s.userId,
        content: "SECRET INTERNAL NOTE: escalate to billing",
        createdAt: now + 2000,
      });
    });

    const ticketId = await asMember.mutation(api.tickets.convertFromConversation, {
      conversationId: s.conversationId,
    });

    const ticket = await asMember.query(api.tickets.get, { id: ticketId });
    expect(ticket?.subject).toBe("Cannot export my CSV report");
    expect(ticket?.defaultSubject).toBeUndefined();
    expect(ticket?.description).toBe(
      "Customer: Cannot export my CSV report\nIt fails with 500.\n\nAgent: We are investigating the export error."
    );
    expect(ticket?.description).not.toContain("SECRET INTERNAL NOTE");
  });

  it("respects an explicitly cleared description", async () => {
    const s = await seed();
    const asMember = t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });

    await t.run(async (ctx) => {
      await ctx.db.insert("messages", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        senderId: s.visitorId,
        senderType: "visitor",
        content: "Hello there",
        createdAt: Date.now(),
      });
    });

    const ticketId = await asMember.mutation(api.tickets.convertFromConversation, {
      conversationId: s.conversationId,
      subject: "Follow up",
      description: "   ",
    });

    const ticket = await asMember.query(api.tickets.get, { id: ticketId });
    expect(ticket?.subject).toBe("Follow up");
    expect(ticket?.description).toBeUndefined();
  });
});
