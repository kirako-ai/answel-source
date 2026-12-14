import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Sender address of the inbox replies (#173): the answel address, or a verified domain. */

const modules = import.meta.glob("../convex/**/*.ts");

// Dummy values: no request ever leaves the tests, the scheduled sends are never run.
const SES_ENV = {
  SES_REGION: "us-east-1",
  SES_ACCOUNT_ID: "123456789012",
  SES_ACCESS_KEY_ID: "AKIADUMMY",
  SES_SECRET_ACCESS_KEY: "dummy-secret",
  SES_CONFIGURATION_SET: "answel-test",
} as const;

let t: ReturnType<typeof convexTest>;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of Object.keys(SES_ENV)) {
    previousEnv[key] = process.env[key];
  }
  Object.assign(process.env, SES_ENV);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  vi.useRealTimers();
});

type Seed = {
  workspaceId: Id<"workspaces">;
  otherWorkspaceId: Id<"workspaces">;
  conversationId: Id<"conversations">;
  userId: Id<"users">;
  sessionId: Id<"authSessions">;
  forwardingAddress: string;
};

async function seed(options: { fromEmail?: string } = {}): Promise<Seed> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
    const userId = await ctx.db.insert("users", {
      email: "admin@acme.test",
      name: "Alice",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    const visitorId = await ctx.db.insert("visitors", {
      sessionId: "session_1",
      workspaceId,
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
    const forwardingAddress = `inbox-${workspaceId.toString().slice(-8)}@mail.answel.com`;
    await ctx.db.insert("emailConfigs", {
      workspaceId,
      forwardingAddress,
      fromEmail: options.fromEmail,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    });
    return {
      workspaceId,
      otherWorkspaceId,
      conversationId,
      userId,
      sessionId,
      forwardingAddress,
    };
  });
}

function asAdmin(s: Seed) {
  return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
}

async function addDomain(
  workspaceId: Id<"workspaces">,
  domain: string,
  status: "verified" | "pending" = "verified"
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("emailSendingDomains", {
      workspaceId,
      domain,
      status,
      records: [],
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function saveConfig(s: Seed, fromEmail?: string) {
  return await asAdmin(s).mutation(api.emailChannel.upsertEmailConfig, {
    workspaceId: s.workspaceId,
    fromName: "Acme support",
    fromEmail,
    enabled: true,
  });
}

async function reply(s: Seed) {
  await asAdmin(s).mutation(api.emailChannel.sendEmailReply, {
    conversationId: s.conversationId,
    agentId: s.userId,
    to: ["customer@example.com"],
    subject: "Re: Hello",
    htmlBody: "<p>Hi</p>",
  });
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  const send = scheduled.find((job) => job.name.includes("sendEmailViaProvider"));
  return (send?.args[0] ?? null) as { fromEmail: string; provider?: string } | null;
}

describe("reply sender address", () => {
  it("replies from the answel address without any setting", async () => {
    const s = await seed();
    const sent = await reply(s);
    expect(sent).toMatchObject({ fromEmail: s.forwardingAddress, provider: "resend" });
  });

  it("the default address is the one that receives the inbound e-mails", async () => {
    const s = await seed();
    const options = await asAdmin(s).query(api.emailChannel.getReplySenderOptions, {
      workspaceId: s.workspaceId,
    });
    expect(options).toEqual({ defaultAddress: s.forwardingAddress, verifiedDomains: [] });
    expect(s.forwardingAddress.endsWith("@mail.answel.com")).toBe(true);
  });

  it("returns null, without throwing, to a member without the integrations permission", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      const membership = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", s.userId).eq("workspaceId", s.workspaceId)
        )
        .first();
      await ctx.db.patch(membership!._id, { permissions: ["settings.workspace", "users.read"] });
    });
    const options = await asAdmin(s).query(api.emailChannel.getReplySenderOptions, {
      workspaceId: s.workspaceId,
    });
    expect(options).toBeNull();
  });

  it("saving the answel address stores no custom address", async () => {
    const s = await seed();
    await saveConfig(s, s.forwardingAddress.toUpperCase());
    const config = await t.run((ctx) =>
      ctx.db
        .query("emailConfigs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceId))
        .first()
    );
    expect(config?.fromEmail).toBeUndefined();
    expect(config?.fromName).toBe("Acme support");
  });

  it("accepts an address on a verified domain and sends from it through SES", async () => {
    const s = await seed();
    await addDomain(s.workspaceId, "acme.test");
    await saveConfig(s, "  Support@Acme.test ");
    const sent = await reply(s);
    expect(sent).toMatchObject({ fromEmail: "support@acme.test", provider: "ses" });
    const options = await asAdmin(s).query(api.emailChannel.getReplySenderOptions, {
      workspaceId: s.workspaceId,
    });
    expect(options.verifiedDomains).toEqual(["acme.test"]);
  });

  it("refuses an address on another domain when saving", async () => {
    const s = await seed();
    await addDomain(s.workspaceId, "acme.test");
    await expect(saveConfig(s, "support@gmail.com")).rejects.toThrow(/verified domain/);
  });

  it("refuses an address on a domain that is not verified yet", async () => {
    const s = await seed();
    await addDomain(s.workspaceId, "acme.test", "pending");
    await expect(saveConfig(s, "support@acme.test")).rejects.toThrow(/verified domain/);
  });

  it("refuses the domain of another workspace", async () => {
    const s = await seed();
    await addDomain(s.otherWorkspaceId, "other.test");
    await expect(saveConfig(s, "support@other.test")).rejects.toThrow(/verified domain/);
  });

  it("refuses the answel address of another workspace", async () => {
    const s = await seed();
    await expect(saveConfig(s, "inbox-abcd1234@mail.answel.com")).rejects.toThrow(
      /verified domain/
    );
  });

  it("refuses at send time an address that is no longer allowed", async () => {
    const s = await seed({ fromEmail: "support@removed.test" });
    await expect(reply(s)).rejects.toThrow(/verified domain/);
    const messages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .filter((q) => q.eq(q.field("conversationId"), s.conversationId))
        .collect()
    );
    expect(messages).toHaveLength(0);
  });

  it("refuses at send time when the domain was verified and is not anymore", async () => {
    const s = await seed({ fromEmail: "support@acme.test" });
    await addDomain(s.workspaceId, "acme.test", "pending");
    await expect(reply(s)).rejects.toThrow(/verified domain/);
  });

  it("refuses to send from a verified domain when SES is not configured", async () => {
    const s = await seed({ fromEmail: "support@acme.test" });
    await addDomain(s.workspaceId, "acme.test");
    delete process.env.SES_ACCOUNT_ID;
    await expect(reply(s)).rejects.toThrow(/not configured/);
  });

  it("keeps the display name settable", async () => {
    const s = await seed();
    await saveConfig(s, undefined);
    const config = await asAdmin(s).query(api.emailChannel.getEmailConfig, {
      workspaceId: s.workspaceId,
    });
    expect(config?.fromName).toBe("Acme support");
  });
});
