import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ConvexClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { Id } from "../convex/_generated/dataModel";

describe("signup settings - invite-only mode", () => {
  let client: ConvexClient;
  let testWorkspaceId: Id<"workspaces">;
  let testUserId: Id<"users">;

  beforeAll(async () => {
    const convexUrl = process.env.CONVEX_URL;
    if (!convexUrl) {
      throw new Error("CONVEX_URL environment variable is required");
    }
    client = new ConvexClient(convexUrl);

    const workspace = await client.mutation(api.testing_helpers.createTestWorkspace, {});
    testWorkspaceId = workspace.workspaceId;
    testUserId = workspace.userId;

    // Set workspace to invite-only mode
    await client.mutation(api.testing_helpers.updateTestSignupSettings, {
      workspaceId: testWorkspaceId,
      signupMode: "invite-only",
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

  it("should set workspace to invite-only mode", async () => {
    const workspace = await client.mutation(api.testing_helpers.getTestWorkspaceFull, {
      id: testWorkspaceId,
    });

    expect(workspace?.signupMode).toBe("invite-only");
  });

  it("should allow invited users to join workspace", async () => {
    const inviteEmail = `invited-${Date.now()}@test.example.com`;

    // Create invitation via test helper (bypasses email sending)
    const inviteResult = await client.mutation(api.testing_helpers.createTestInvitation, {
      workspaceId: testWorkspaceId,
      email: inviteEmail,
      role: "agent",
      invitedBy: testUserId,
    });

    expect(inviteResult.invitationId).toBeDefined();
  });
});

describe("signup settings - domain allowlist mode", () => {
  let client: ConvexClient;
  let testWorkspaceId: Id<"workspaces">;

  beforeAll(async () => {
    const convexUrl = process.env.CONVEX_URL;
    if (!convexUrl) {
      throw new Error("CONVEX_URL environment variable is required");
    }
    client = new ConvexClient(convexUrl);

    const workspace = await client.mutation(api.testing_helpers.createTestWorkspace, {});
    testWorkspaceId = workspace.workspaceId;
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

  it("should set workspace to domain-allowlist mode", async () => {
    const allowedDomains = ["company.com", "partner.org"];

    await client.mutation(api.testing_helpers.updateTestSignupSettings, {
      workspaceId: testWorkspaceId,
      signupMode: "domain-allowlist",
      allowedDomains,
    });

    const ws = await client.mutation(api.testing_helpers.getTestWorkspaceFull, {
      id: testWorkspaceId,
    });

    expect(ws?.signupMode).toBe("domain-allowlist");
    expect(ws?.allowedDomains).toEqual(allowedDomains);
  });

  it("should store allowed domains correctly", async () => {
    const allowedDomains = ["acme.com", "widgets.io"];

    await client.mutation(api.testing_helpers.updateTestSignupSettings, {
      workspaceId: testWorkspaceId,
      signupMode: "domain-allowlist",
      allowedDomains,
    });

    const ws = await client.mutation(api.testing_helpers.getTestWorkspaceFull, {
      id: testWorkspaceId,
    });

    expect(ws?.allowedDomains).toContain("acme.com");
    expect(ws?.allowedDomains).toContain("widgets.io");
  });

  it("should clear allowed domains when switching to invite-only", async () => {
    // First set domain-allowlist with domains
    await client.mutation(api.testing_helpers.updateTestSignupSettings, {
      workspaceId: testWorkspaceId,
      signupMode: "domain-allowlist",
      allowedDomains: ["test.com"],
    });

    // Then switch to invite-only
    await client.mutation(api.testing_helpers.updateTestSignupSettings, {
      workspaceId: testWorkspaceId,
      signupMode: "invite-only",
    });

    const ws = await client.mutation(api.testing_helpers.getTestWorkspaceFull, {
      id: testWorkspaceId,
    });

    expect(ws?.signupMode).toBe("invite-only");
    expect(ws?.allowedDomains).toEqual([]);
  });
});

describe("auth method visibility", () => {
  let client: ConvexClient;
  let testWorkspaceId: Id<"workspaces">;

  beforeAll(async () => {
    const convexUrl = process.env.CONVEX_URL;
    if (!convexUrl) {
      throw new Error("CONVEX_URL environment variable is required");
    }
    client = new ConvexClient(convexUrl);

    const workspace = await client.mutation(api.testing_helpers.createTestWorkspace, {});
    testWorkspaceId = workspace.workspaceId;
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

  it("should redact signup settings in unauthenticated discovery metadata", async () => {
    await client.mutation(api.testing_helpers.updateTestSignupSettings, {
      workspaceId: testWorkspaceId,
      signupMode: "domain-allowlist",
      allowedDomains: ["test.com"],
    });

    // Discovery endpoint returns metadata from the first workspace
    const metadata = await client.query(api.discovery.getMetadata, {});

    expect(metadata).not.toHaveProperty("authMethods");
    expect(metadata).not.toHaveProperty("signupMode");
  });

  it("should return the fixed product name, never a workspace name", async () => {
    const workspace = await client.mutation(api.testing_helpers.getTestWorkspaceFull, {
      id: testWorkspaceId,
    });
    expect(workspace?.name).toBeTruthy();

    const metadata = await client.query(api.discovery.getMetadata, {});

    expect(metadata.name).toBe("answel");
    expect(metadata.name).not.toBe(workspace?.name);
  });
});
