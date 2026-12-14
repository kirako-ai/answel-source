import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ConvexClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";
import { authenticateClientForWorkspace } from "./helpers/authSession";

describe("visitors - advanced", () => {
  let client: ConvexClient;
  let testWorkspaceId: Id<"workspaces">;

  beforeAll(async () => {
    const convexUrl = process.env.CONVEX_URL;
    if (!convexUrl) {
      throw new Error("CONVEX_URL environment variable is required");
    }
    client = new ConvexClient(convexUrl);
    testWorkspaceId = (await authenticateClientForWorkspace(client)).workspaceId;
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

  it("should update location for visitor", async () => {
    const visitor = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
    });

    await client.mutation(api.visitors.updateLocation, {
      visitorId: visitor.visitorId,
      location: {
        city: "New York",
        country: "United States",
      },
    });

    const updated = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: visitor.visitorId,
    });

    expect(updated?.location?.city).toBe("New York");
  });

  it("should not merge visitors when identifying with an existing email (#264)", async () => {
    const email = `merge-test-${Date.now()}@test.com`;

    // Create first visitor with email
    const visitor1 = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
      email,
      name: "Original Visitor",
    });

    // Create a conversation for visitor1
    await client.mutation(api.testing_helpers.createTestConversation, {
      workspaceId: testWorkspaceId,
      visitorId: visitor1.visitorId,
    });

    // Create second visitor without email
    const visitor2 = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
    });
    const visitor2Session = await client.mutation(api.testing_helpers.createTestSessionToken, {
      visitorId: visitor2.visitorId,
      workspaceId: testWorkspaceId,
    });

    // Identify visitor2 with the same email: without a verified identity the email only describes
    // visitor2, both profiles stay
    const identified = await client.mutation(api.visitors.identify, {
      visitorId: visitor2.visitorId,
      sessionToken: visitor2Session.sessionToken,
      email,
      name: "Updated Name",
    });

    expect(identified?._id).toBe(visitor2.visitorId);
    expect(identified?.email).toBe(email);
    expect(identified?.name).toBe("Updated Name");

    const original = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: visitor1.visitorId,
    });
    expect(original?.name).toBe("Original Visitor");
  });

  it("should identify visitor and merge custom attributes", async () => {
    const visitor = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
    });
    const session = await client.mutation(api.testing_helpers.createTestSessionToken, {
      visitorId: visitor.visitorId,
      workspaceId: testWorkspaceId,
    });

    await client.mutation(api.visitors.identify, {
      visitorId: visitor.visitorId,
      sessionToken: session.sessionToken,
      customAttributes: {
        plan: "pro",
        feature2: true,
      },
    });

    const updated = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: visitor.visitorId,
    });

    expect(updated?.customAttributes?.plan).toBe("pro");
    expect(updated?.customAttributes?.feature2).toBe(true);
  });

  it("should track firstSeenAt and lastSeenAt", async () => {
    const visitor = await client.mutation(api.testing_helpers.createTestVisitor, {
      workspaceId: testWorkspaceId,
    });

    const initial = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: visitor.visitorId,
    });

    const firstSeenAt = initial?.firstSeenAt;
    const initialLastSeenAt = initial?.lastSeenAt;

    expect(firstSeenAt).toBeDefined();
    expect(initialLastSeenAt).toBeDefined();

    // Wait a bit and update
    await new Promise((resolve) => setTimeout(resolve, 10));

    await client.mutation(api.visitors.heartbeat, {
      visitorId: visitor.visitorId,
    });

    const updated = await client.mutation(api.testing_helpers.getTestVisitor, {
      id: visitor.visitorId,
    });

    expect(updated?.firstSeenAt).toBe(firstSeenAt);
    expect(updated?.lastSeenAt).toBeGreaterThan(initialLastSeenAt!);
  });
});
