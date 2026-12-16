import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const buildSupportIdentity = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supportIdentity", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/supportIdentity")>("@/lib/supportIdentity");
  return { ...actual, buildSupportIdentity };
});

import { POST } from "./route";

function request(headers: Record<string, string>, body?: unknown): NextRequest {
  return new Request("https://app.answel.com/api/support-identity", {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/support-identity", () => {
  beforeEach(() => {
    buildSupportIdentity.mockReset();
    vi.stubEnv("ANSWEL_SUPPORT_WORKSPACE_ID", "support_ws");
    vi.stubEnv("ANSWEL_SUPPORT_IDENTITY_SECRET", "s3cret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers 404 when the support widget is not configured", async () => {
    vi.stubEnv("ANSWEL_SUPPORT_IDENTITY_SECRET", "");
    const response = await POST(request({ authorization: "Bearer t" }));
    expect(response.status).toBe(404);
    expect(buildSupportIdentity).not.toHaveBeenCalled();
  });

  it("answers 401 without a token", async () => {
    const response = await POST(request({}));
    expect(response.status).toBe(401);
    expect(buildSupportIdentity).not.toHaveBeenCalled();
  });

  it("answers 401 when the backend does not know the token", async () => {
    buildSupportIdentity.mockResolvedValue(null);
    const response = await POST(request({ authorization: "Bearer t" }, { workspaceId: "ws" }));
    expect(response.status).toBe(401);
  });

  it("returns the identity of the caller, never cached", async () => {
    buildSupportIdentity.mockResolvedValue({ workspaceId: "support_ws", user: { userId: "u" } });
    const response = await POST(request({ authorization: "Bearer t" }, { workspaceId: "ws" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(buildSupportIdentity).toHaveBeenCalledWith(
      { workspaceId: "support_ws", identitySecret: "s3cret" },
      "t",
      "ws"
    );
    expect(await response.json()).toEqual({ workspaceId: "support_ws", user: { userId: "u" } });
  });

  it("answers 502 when the backend fails", async () => {
    buildSupportIdentity.mockRejectedValue(new Error("down"));
    const response = await POST(request({ authorization: "Bearer t" }));
    expect(response.status).toBe(502);
  });
});
