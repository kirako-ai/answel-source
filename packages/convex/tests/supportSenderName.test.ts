import { beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

/** A visitor never sees a teammate's email address as the sender name (#221). */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  t = convexTest(schema, modules);
});

async function seed(agentName: string | undefined) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
      createdAt: now,
    });
    const sessionToken = "wst_sender_name";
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
      email: "alice@example.com",
      name: agentName,
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    await ctx.db.insert("messages", {
      conversationId,
      workspaceId,
      senderId: userId,
      senderType: "agent",
      content: "Hello",
      createdAt: now,
    });
    return { conversationId, sessionToken, userId, sessionId };
  });
}

type Seed = Awaited<ReturnType<typeof seed>>;

async function visitorSenderName(s: Seed) {
  const messages = await t.query(api.messages.list, {
    conversationId: s.conversationId,
    sessionToken: s.sessionToken,
  });
  return messages[0]?.senderName;
}

async function teamSenderName(s: Seed) {
  const messages = await t
    .withIdentity({ subject: `${s.userId}|${s.sessionId}` })
    .query(api.messages.list, { conversationId: s.conversationId });
  return messages[0]?.senderName;
}

describe("support sender name", () => {
  it("shows the teammate's name to the visitor and the team", async () => {
    const s = await seed("Alice");
    expect(await visitorSenderName(s)).toBe("Alice");
    expect(await teamSenderName(s)).toBe("Alice");
  });

  it("shows Support to the visitor when the teammate has no name, never the email", async () => {
    const s = await seed(undefined);
    expect(await visitorSenderName(s)).toBe("Support");
    expect(await teamSenderName(s)).toBe("alice@example.com");
  });
});
