import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ConvexClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";

describe("emailChannel", () => {
  let client: ConvexClient;
  let testWorkspaceId: Id<"workspaces">;
  let testVisitorId: Id<"visitors">;
  let testUserId: Id<"users">;
  let testForwardingAddress: string;

  beforeAll(async () => {
    const convexUrl = process.env.CONVEX_URL;
    if (!convexUrl) {
      throw new Error("CONVEX_URL environment variable is required");
    }
    client = new ConvexClient(convexUrl);

    const workspace = await client.mutation(api.testing_helpers.createTestWorkspace, {});
    testWorkspaceId = workspace.workspaceId;

    const user = await client.mutation(api.testing_helpers.createTestUser, {
      workspaceId: testWorkspaceId,
      role: "agent",
    });
    testUserId = user.userId;

    const visitor = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      email: "customer@example.com",
      name: "Test Customer",
    });
    testVisitorId = visitor.visitorId;

    const emailConfig = await client.mutation(api.testing_helpers.createTestEmailConfig, {
      workspaceId: testWorkspaceId,
      enabled: true,
      fromName: "Support Team",
      fromEmail: "support@test.example.com",
      signature: "Best regards",
    });
    testForwardingAddress = emailConfig.forwardingAddress;
  });

  afterAll(async () => {
    if (testWorkspaceId) {
      try {
        await client.mutation(api.testing_helpers.cleanupTestData, {
          workspaceId: testWorkspaceId,
        });
      } catch (e) {
        console.warn("Cleanup failed:", e);
      }
    }
    await client.close();
  });

  it("email config read is hidden for unauthenticated callers", async () => {
    const config = await client.query(api.emailChannel.getEmailConfig, {
      workspaceId: testWorkspaceId,
    });

    expect(config).toBeNull();
  });

  it("email config writes require authentication", async () => {
    await expect(
      client.mutation(api.emailChannel.upsertEmailConfig, {
        workspaceId: testWorkspaceId,
        fromName: "Updated Support",
        fromEmail: "updated@test.example.com",
        enabled: true,
      })
    ).rejects.toThrow("Not authenticated");
  });

  it("webhook-only handlers are not exposed to clients", async () => {
    // Only the inbound webhook route (http.ts) may call them: they are internal functions.
    const lookup = makeFunctionReference<"query">("emailChannel:getEmailConfigByForwardingAddress");
    await expect(
      client.query(lookup, { forwardingAddress: testForwardingAddress })
    ).rejects.toThrow();

    const inbound = makeFunctionReference<"mutation">("emailChannel:processInboundEmail");
    await expect(
      client.mutation(inbound, {
        workspaceId: testWorkspaceId,
        from: "newcustomer@example.com",
        to: [testForwardingAddress],
        subject: "Need help",
        textBody: "I need help with my order",
        messageId: `<test-msg-${Date.now()}@example.com>`,
      })
    ).rejects.toThrow();

    const forwarded = makeFunctionReference<"mutation">("emailChannel:processForwardedEmail");
    await expect(
      client.mutation(forwarded, {
        workspaceId: testWorkspaceId,
        forwarderEmail: "agent@company.com",
        originalFrom: "Original Customer <original@customer.com>",
        to: [testForwardingAddress],
        subject: "Fwd: Customer inquiry",
        textBody: "Forwarded body",
        messageId: `<forwarded-${Date.now()}@example.com>`,
      })
    ).rejects.toThrow();
  });

  it("email thread list stays protected for unauthenticated callers", async () => {
    const conv = await client.mutation(api.testing_helpers.createTestEmailConversation, {
      workspaceId: testWorkspaceId,
      visitorId: testVisitorId,
      subject: "Thread list test",
    });

    await client.mutation(api.testing_helpers.createTestEmailThread, {
      workspaceId: testWorkspaceId,
      conversationId: conv.conversationId,
      messageId: `<thread-${Date.now()}@example.com>`,
      subject: "Thread list test",
      senderEmail: "customer@example.com",
    });

    const threads = await client.query(api.emailChannel.listEmailThreads, {
      conversationId: conv.conversationId,
    });

    expect(threads).toEqual([]);
  });

  it("agent reply endpoint requires authentication", async () => {
    const conv = await client.mutation(api.testing_helpers.createTestEmailConversation, {
      workspaceId: testWorkspaceId,
      visitorId: testVisitorId,
      subject: "Reply auth test",
    });

    await expect(
      client.mutation(api.emailChannel.sendEmailReply, {
        conversationId: conv.conversationId,
        agentId: testUserId,
        to: ["customer@example.com"],
        subject: "Re: Reply auth test",
        htmlBody: "<p>Hi</p>",
      })
    ).rejects.toThrow("Not authenticated");
  });
});
