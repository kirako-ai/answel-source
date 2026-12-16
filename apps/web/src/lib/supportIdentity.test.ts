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
    user: { _id: "user_1", email: "jane@example.com", name: "Jane", workspaceId: "ws_a" },
    workspaces: [
      { _id: "ws_a", name: "Acme" },
      { _id: "ws_b", name: "Beta" },
    ],
  };

  it("identifies the member with a hash, attributes and the support workspace", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockResolvedValue({ status: "trialing" });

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
        customAttributes: { workspace: "Beta", workspaceId: "ws_b", plan: "trialing" },
      },
    });
  });

  it("ignores a workspace the member does not belong to", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockResolvedValue({ status: "active" });

    const identity = await buildSupportIdentity(config, "token", "someone_elses");

    expect(identity?.user.customAttributes.workspaceId).toBe("ws_a");
  });

  it("keeps the identity when billing cannot be read", async () => {
    queries.currentUser.mockResolvedValue(signedIn);
    queries.billing.mockRejectedValue(new Error("boom"));

    const identity = await buildSupportIdentity(config, "token", undefined);

    expect(identity?.user.customAttributes).toEqual({ workspace: "Acme", workspaceId: "ws_a" });
  });

  it("returns nothing without a signed-in user", async () => {
    queries.currentUser.mockResolvedValue(null);
    expect(await buildSupportIdentity(config, "token", undefined)).toBeNull();
  });
});
