import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => ({ currentUser: vi.fn(), billing: vi.fn() }));

vi.mock("@/lib/convex/server", () => ({
  serverQueryRef: (name: string) => name,
  resolveServerConvexUrl: async () => "https://backend.example.convex.cloud",
  runServerQueryAsUser: async (ref: string, args: unknown, token: string) =>
    ref === "auth:currentUser" ? queries.currentUser(args, token) : queries.billing(args, token),
}));

import { buildSupportIdentity, computeUserHash, readSupportConfig } from "./supportIdentity";

const config = { workspaceId: "support_ws", identitySecret: "s3cret" };

describe("readSupportConfig", () => {
  it("is off unless both values are set", () => {
    expect(readSupportConfig({})).toBeNull();
    expect(readSupportConfig({ ANSWEL_SUPPORT_WORKSPACE_ID: "w" })).toBeNull();
    expect(readSupportConfig({ ANSWEL_SUPPORT_IDENTITY_SECRET: "x" })).toBeNull();
    expect(
      readSupportConfig({
        ANSWEL_SUPPORT_WORKSPACE_ID: " w ",
        ANSWEL_SUPPORT_IDENTITY_SECRET: " x ",
      })
    ).toEqual({ workspaceId: "w", identitySecret: "x" });
  });
});

describe("computeUserHash", () => {
  it("is the hex HMAC-SHA256 of the user id", () => {
    expect(computeUserHash("user_1", "s3cret")).toBe(
      createHmac("sha256", "s3cret").update("user_1").digest("hex")
    );
  });
});

describe("buildSupportIdentity", () => {
  beforeEach(() => {
    queries.currentUser.mockReset();
    queries.billing.mockReset();
  });

  const signedIn = {
    user: {
      _id: "user_1",
      email: "jane@example.com",
      name: "Jane",
      workspaceId: "ws_a",
      role: "admin",
      createdAt: Date.UTC(2026, 11, 16, 14, 30, 0),
    },
    workspaces: [
      { _id: "ws_a", name: "Acme", role: "owner" },
      { _id: "ws_b", name: "Beta", role: "agent" },
    ],
  };

  it("identifies the member with a hash, attributes and the support workspace", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockResolvedValue({
      status: "trialing",
      founder: { current: false },
      seats: { members: 3 },
    });

    const identity = await buildSupportIdentity(config, "token", "ws_b");

    expect(queries.currentUser).toHaveBeenCalledWith({}, "token");
    expect(queries.billing).toHaveBeenCalledWith({ workspaceId: "ws_b" }, "token");
    expect(identity).toEqual({
      convexUrl: "https://backend.example.convex.cloud",
      workspaceId: "support_ws",
      user: {
        userId: "user_1",
        email: "jane@example.com",
        name: "Jane",
        userHash: computeUserHash("user_1", "s3cret"),
        customAttributes: {
          signedUpAt: "2026-12-16",
          workspace: "Beta",
          workspaceId: "ws_b",
          plan: "trial",
          subscriptionStatus: "trialing",
          memberCount: 3,
          role: "agent",
        },
      },
    });
  });

  it("maps founder and standard paid plans consistently with backend contact sync", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockResolvedValue({
      status: "active",
      founder: { current: true },
      seats: { members: 2 },
    });

    const founderIdentity = await buildSupportIdentity(config, "token", "ws_a");
    expect(founderIdentity?.user.customAttributes.plan).toBe("founder");
    expect(founderIdentity?.user.customAttributes.subscriptionStatus).toBe("active");
    expect(founderIdentity?.user.customAttributes.memberCount).toBe(2);

    queries.billing.mockResolvedValue({
      status: "active",
      founder: { current: false },
      seats: { members: 5 },
    });

    const standardIdentity = await buildSupportIdentity(config, "token", "ws_a");
    expect(standardIdentity?.user.customAttributes.plan).toBe("standard");
    expect(standardIdentity?.user.customAttributes.subscriptionStatus).toBe("active");
    expect(standardIdentity?.user.customAttributes.memberCount).toBe(5);
  });

  it("ignores a workspace the member does not belong to", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockResolvedValue({ status: "active" });

    const identity = await buildSupportIdentity(config, "token", "someone_elses");

    expect(identity?.user.customAttributes.workspaceId).toBe("ws_a");
    expect(identity?.user.customAttributes.role).toBe("owner");
  });

  it("keeps the identity when billing cannot be read", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockRejectedValue(new Error("boom"));

    const identity = await buildSupportIdentity(config, "token", undefined);

    expect(identity?.user.customAttributes).toEqual({
      signedUpAt: "2026-12-16",
      workspace: "Acme",
      workspaceId: "ws_a",
      role: "owner",
    });
  });

  it("falls back to user.role and omits signedUpAt when createdAt is missing", async () => {
    queries.currentUser.mockResolvedValue({
      user: { _id: "user_2", email: "alex@example.com", workspaceId: "ws_c", role: "admin" },
      workspaces: [{ _id: "ws_c", name: "Gamma" }],
    });
    queries.billing.mockResolvedValue({ status: "active" });

    const identity = await buildSupportIdentity(config, "token", "ws_c");

    expect(identity?.user.customAttributes).toEqual({
      workspace: "Gamma",
      workspaceId: "ws_c",
      plan: "standard",
      subscriptionStatus: "active",
      role: "admin",
    });
  });

  it("returns nothing without a signed-in user", async () => {
    queries.currentUser.mockResolvedValue(null);
    expect(await buildSupportIdentity(config, "token", undefined)).toBeNull();
  });
});
