import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

// #290: a non-empty origin allowlist still rejects a web origin that is not on
// the list, and no longer rejects a mobile SDK that sends no web origin.

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;

beforeEach(() => {
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

async function seedWorkspace(allowedOrigins?: string[]): Promise<Id<"workspaces">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: Date.now(),
      ...(allowedOrigins !== undefined ? { allowedOrigins } : {}),
    });
  });
}

describe("allowed origins and mobile SDKs", () => {
  it("accepts a web origin that is on the list", async () => {
    const workspaceId = await seedWorkspace(["https://allowed.com"]);

    const booted = await t.mutation(api.widgetSessions.boot, {
      workspaceId,
      sessionId: "session-web-allowed",
      origin: "https://allowed.com",
    });

    expect(booted.visitor._id).toBeTruthy();
    expect(booted.sessionToken).toMatch(/^wst_/);
  });

  it("rejects a web origin that is not on the list", async () => {
    const workspaceId = await seedWorkspace(["https://allowed.com"]);

    await expect(
      t.mutation(api.widgetSessions.boot, {
        workspaceId,
        sessionId: "session-web-blocked",
        origin: "https://evil.com",
      })
    ).rejects.toThrow(/Origin validation failed/);
  });

  it("rejects a disallowed web origin even when the caller claims to be mobile", async () => {
    const workspaceId = await seedWorkspace(["https://allowed.com"]);

    await expect(
      t.mutation(api.widgetSessions.boot, {
        workspaceId,
        sessionId: "session-mobile-evil-origin",
        origin: "https://evil.com",
        clientPlatform: "ios",
      })
    ).rejects.toThrow(/Origin not in allowed list/);

    await expect(
      t.query(api.workspaces.validateOrigin, {
        workspaceId,
        origin: "https://evil.com",
        clientPlatform: "android",
      })
    ).resolves.toMatchObject({ valid: false, reason: "Origin not in allowed list" });
  });

  it("accepts a mobile client with no origin when the list is set", async () => {
    const workspaceId = await seedWorkspace(["https://allowed.com"]);

    const booted = await t.mutation(api.widgetSessions.boot, {
      workspaceId,
      sessionId: "session-ios",
      clientPlatform: "ios",
    });

    await t.mutation(api.visitors.identify, {
      sessionToken: booted.sessionToken,
      clientPlatform: "ios",
      name: "Ada",
    });
    // A later call can omit the platform: it was stored on the session at boot.
    await t.mutation(api.visitors.heartbeat, {
      visitorId: booted.visitor._id,
      sessionToken: booted.sessionToken,
    });

    const fromDevice = await t.mutation(api.widgetSessions.boot, {
      workspaceId,
      sessionId: "session-android-device",
      device: { platform: "android" },
    });
    expect(fromDevice.sessionToken).toMatch(/^wst_/);

    await expect(
      t.query(api.workspaces.validateOrigin, {
        workspaceId,
        origin: "",
        clientPlatform: "android",
      })
    ).resolves.toMatchObject({ valid: true });
  });

  it("still rejects a browser call that sends no origin when the list is set", async () => {
    const workspaceId = await seedWorkspace(["https://allowed.com"]);

    await expect(
      t.mutation(api.widgetSessions.boot, {
        workspaceId,
        sessionId: "session-browser-no-origin",
        device: { platform: "web" },
      })
    ).rejects.toThrow(/Origin header is required/);

    const web = await t.mutation(api.widgetSessions.boot, {
      workspaceId,
      sessionId: "session-web",
      origin: "https://allowed.com",
    });
    await expect(
      t.mutation(api.visitors.heartbeat, {
        visitorId: web.visitor._id,
        sessionToken: web.sessionToken,
      })
    ).rejects.toThrow(/Origin header is required/);

    await expect(
      t.query(api.workspaces.validateOrigin, {
        workspaceId,
        origin: "",
      })
    ).resolves.toMatchObject({ valid: false });
  });

  it("leaves an empty allowlist unrestricted", async () => {
    const empty = await seedWorkspace([]);
    const unset = await seedWorkspace();

    const withoutOrigin = await t.mutation(api.widgetSessions.boot, {
      workspaceId: empty,
      sessionId: "session-empty-list",
    });
    expect(withoutOrigin.sessionToken).toMatch(/^wst_/);

    const anyOrigin = await t.mutation(api.widgetSessions.boot, {
      workspaceId: empty,
      sessionId: "session-empty-list-origin",
      origin: "https://anywhere.example",
    });
    expect(anyOrigin.visitor._id).toBeTruthy();

    const unsetList = await t.mutation(api.widgetSessions.boot, {
      workspaceId: unset,
      sessionId: "session-unset-list",
    });
    expect(unsetList.sessionToken).toMatch(/^wst_/);

    await expect(
      t.query(api.workspaces.validateOrigin, {
        workspaceId: empty,
        origin: "not-a-valid-origin",
      })
    ).resolves.toMatchObject({ valid: true, reason: "No origin restrictions configured" });
  });
});
