import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import schema from "../convex/schema";
import { evaluateSeriesReadiness } from "../convex/series/readiness";

/** Series e-mails go out with the workspace sender on a verified domain (#25, #316). */

const modules = import.meta.glob("../convex/**/*.ts");

async function readinessCodes(options: {
  sender: boolean;
  verified: boolean;
  inboxChannel: boolean;
}) {
  const t = convexTest(schema, modules);
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await ctx.db.insert("emailSendingDomains", {
      workspaceId,
      domain: "acme.test",
      status: options.verified ? "verified" : "pending",
      records: [],
      createdAt: now,
      updatedAt: now,
    });
    if (options.sender) {
      await ctx.db.insert("emailSenders", {
        workspaceId,
        fromName: "Acme",
        fromEmail: "hello@acme.test",
        updatedAt: now,
      });
    }
    if (options.inboxChannel) {
      await ctx.db.insert("emailConfigs", {
        workspaceId,
        enabled: true,
        forwardingAddress: "inbox@acme.test",
        createdAt: now,
        updatedAt: now,
      });
    }
    const seriesId = await ctx.db.insert("series", {
      workspaceId,
      name: "Welcome",
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("seriesBlocks", {
      seriesId,
      type: "email",
      position: { x: 0, y: 0 },
      config: { subject: "Hello", body: "Welcome" },
      createdAt: now,
      updatedAt: now,
    });
    const series = await ctx.db.get(seriesId);
    const readiness = await evaluateSeriesReadiness(ctx, series!);
    return readiness.blockers.map((issue) => issue.code);
  });
}

describe("series readiness for e-mail blocks", () => {
  it("passes with a sender on a verified domain, without the inbox e-mail channel", async () => {
    const codes = await readinessCodes({ sender: true, verified: true, inboxChannel: false });
    expect(codes).not.toContain("SERIES_EMAIL_SENDER_NOT_CONFIGURED");
  });

  it("blocks without a sender, even with the inbox e-mail channel enabled", async () => {
    const codes = await readinessCodes({ sender: false, verified: true, inboxChannel: true });
    expect(codes).toContain("SERIES_EMAIL_SENDER_NOT_CONFIGURED");
  });

  it("blocks when the sender's domain is not verified", async () => {
    const codes = await readinessCodes({ sender: true, verified: false, inboxChannel: false });
    expect(codes).toContain("SERIES_EMAIL_SENDER_NOT_CONFIGURED");
  });
});
