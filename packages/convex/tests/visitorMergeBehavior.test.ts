import { createHmac } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ConvexClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { authenticateClientForWorkspace } from "./helpers/authSession";

// Since #264 a visitor is merged into an existing contact only through a verified identity (HMAC
// of the user id). An e-mail alone never merges: see "keeps a typed e-mail on the visitor" below.
const IDENTITY_SECRET = "test-secret-for-merge-behavior";

function userHash(userId: string): string {
  return createHmac("sha256", IDENTITY_SECRET).update(userId).digest("hex");
}

describe("visitor merge behavior", () => {
  let client: ConvexClient;
  let testWorkspaceId: Id<"workspaces">;

  beforeAll(async () => {
    const convexUrl = process.env.CONVEX_URL;
    if (!convexUrl) {
      throw new Error("CONVEX_URL environment variable is required");
    }
    client = new ConvexClient(convexUrl);
    testWorkspaceId = (await authenticateClientForWorkspace(client)).workspaceId;
    await client.mutation(api.testing_helpers.updateWorkspaceSettings, {
      workspaceId: testWorkspaceId,
      identityVerificationEnabled: true,
      identityVerificationMode: "optional",
      identitySecret: IDENTITY_SECRET,
    });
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

  it("merges into a deterministic canonical visitor and persists merge traceability", async () => {
    const email = `merge-canonical-${Date.now()}@test.com`;
    const externalUserId = `merge-canonical-${Date.now()}`;

    const canonicalFirst = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      email,
      name: "Canonical First",
      externalUserId,
      identityVerified: true,
    });
    const canonicalFirstBefore = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: canonicalFirst.visitorId,
    });

    await new Promise((resolve) => setTimeout(resolve, 5));
    const canonicalSecond = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      email,
      name: "Canonical Second",
      externalUserId,
      identityVerified: true,
    });

    const source = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      name: "Source Visitor",
    });
    const sourceBefore = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: source.visitorId,
    });
    expect(sourceBefore).not.toBeNull();

    const sourceSession = await client.mutation(api.testing_helpers.createTestSessionToken, {
      visitorId: source.visitorId,
      workspaceId: testWorkspaceId,
    });
    const sourcePushToken = await client.mutation(api.testing_helpers.createTestVisitorPushToken, {
      visitorId: source.visitorId,
      token: `ExponentPushToken[merge-src-${Date.now()}]`,
    });
    const sourceConversation = await client.mutation(api.testing_helpers.createTestConversation, {
      workspaceId: testWorkspaceId,
      visitorId: source.visitorId,
    });

    const merged = await client.mutation(api.visitors.identify, {
      visitorId: source.visitorId,
      sessionToken: sourceSession.sessionToken,
      email,
      name: "Merged Visitor Name",
      externalUserId,
      userHash: userHash(externalUserId),
    });

    expect(merged?._id).toBe(canonicalFirst.visitorId);
    expect(merged?._id).not.toBe(canonicalSecond.visitorId);

    const canonicalAfter = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: canonicalFirst.visitorId,
    });
    expect(canonicalAfter).not.toBeNull();
    expect(canonicalAfter?.name).toBe("Merged Visitor Name");
    expect(canonicalAfter?.readableId).toBe(canonicalFirstBefore?.readableId);

    const deletedSource = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: source.visitorId,
    });
    expect(deletedSource).toBeNull();

    const reassignedConversation = await client.mutation(api.testing_helpers.getTestConversation, {
      id: sourceConversation.conversationId,
    });
    expect(reassignedConversation?.visitorId).toBe(canonicalFirst.visitorId);

    const sessionValidation = await client.query(api.widgetSessions.validateSessionToken, {
      workspaceId: testWorkspaceId,
      sessionToken: sourceSession.sessionToken,
    });
    expect(sessionValidation).toMatchObject({
      valid: true,
      visitorId: canonicalFirst.visitorId,
    });

    const replyRecipients = (await client.mutation(
      api.testing_helpers.getTestVisitorRecipientsForSupportReply,
      {
        conversationId: sourceConversation.conversationId,
        channel: "chat",
      }
    )) as { emailRecipient: string | null; pushTokens: string[] };
    expect(replyRecipients.pushTokens).toContain(sourcePushToken.token);

    const mergeHistory = await client.query(api.visitors.getMergeHistory, {
      workspaceId: testWorkspaceId,
      visitorId: canonicalFirst.visitorId,
      limit: 20,
    });

    expect(mergeHistory.status).toBe("ok");
    if (mergeHistory.status === "ok") {
      const entry = mergeHistory.entries.find((item) => item.sourceVisitorId === source.visitorId);
      expect(entry).toBeDefined();
      expect(entry?.targetVisitorId).toBe(canonicalFirst.visitorId);
      expect(entry?.reason).toBe("verified_identity");
      expect(entry?.workspaceId).toBe(testWorkspaceId);
      expect(entry?.sourceVisitorReadableId).toBe(sourceBefore?.readableId ?? null);
      expect(entry?.targetVisitorReadableId).toBe(canonicalFirstBefore?.readableId ?? null);
      expect(entry?.mergedAt).toBeGreaterThan(0);
      expect(entry?.reassignedConversations).toBeGreaterThanOrEqual(1);
      expect(entry?.reassignedSessions).toBeGreaterThanOrEqual(1);
      expect(entry?.migratedPushTokens).toBeGreaterThanOrEqual(1);
    }
  });

  it("keeps merged conversations visible via canonical identity for the source session", async () => {
    const email = `merge-continuity-${Date.now()}@test.com`;
    const externalUserId = `merge-continuity-${Date.now()}`;

    const canonical = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      email,
      name: "Canonical",
      externalUserId,
      identityVerified: true,
    });
    const source = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      name: "Source",
    });

    const canonicalConversation = await client.mutation(
      api.testing_helpers.createTestConversation,
      {
        workspaceId: testWorkspaceId,
        visitorId: canonical.visitorId,
      }
    );
    const sourceConversation = await client.mutation(api.testing_helpers.createTestConversation, {
      workspaceId: testWorkspaceId,
      visitorId: source.visitorId,
    });

    const sourceSession = await client.mutation(api.testing_helpers.createTestSessionToken, {
      visitorId: source.visitorId,
      workspaceId: testWorkspaceId,
    });

    const merged = await client.mutation(api.visitors.identify, {
      visitorId: source.visitorId,
      sessionToken: sourceSession.sessionToken,
      email,
      externalUserId,
      userHash: userHash(externalUserId),
    });
    expect(merged?._id).toBe(canonical.visitorId);

    const conversations = await client.query(api.conversations.listByVisitor, {
      workspaceId: testWorkspaceId,
      sessionToken: sourceSession.sessionToken,
    });

    const conversationIds = new Set(conversations.map((conversation) => conversation._id));
    expect(conversationIds.has(canonicalConversation.conversationId)).toBe(true);
    expect(conversationIds.has(sourceConversation.conversationId)).toBe(true);
  });

  it("keeps a typed e-mail on the visitor, without merge or access to the contact (#264)", async () => {
    const email = `merge-typed-email-${Date.now()}@test.com`;

    const contact = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      email,
      name: "Contact",
    });
    const contactConversation = await client.mutation(api.testing_helpers.createTestConversation, {
      workspaceId: testWorkspaceId,
      visitorId: contact.visitorId,
    });

    const anonymous = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      name: "Anonymous",
    });
    const anonymousSession = await client.mutation(api.testing_helpers.createTestSessionToken, {
      visitorId: anonymous.visitorId,
      workspaceId: testWorkspaceId,
    });

    const identified = await client.mutation(api.visitors.identify, {
      visitorId: anonymous.visitorId,
      sessionToken: anonymousSession.sessionToken,
      email,
    });
    expect(identified?._id).toBe(anonymous.visitorId);
    expect(identified?.email).toBe(email);

    const conversations = await client.query(api.conversations.listByVisitor, {
      workspaceId: testWorkspaceId,
      sessionToken: anonymousSession.sessionToken,
    });
    expect(conversations.map((conversation) => conversation._id)).not.toContain(
      contactConversation.conversationId
    );

    const contactAfter = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: contact.visitorId,
    });
    expect(contactAfter).not.toBeNull();
  });
});
