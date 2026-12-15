import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { DAY_MS, startWorkspaceTrial } from "../convex/billing/access";

const modules = import.meta.glob("../convex/**/*.ts");

const ENV = {
  // Billing enforced, dummy values: nothing reaches Stripe or Resend
  STRIPE_SECRET_KEY: "sk_test_dummy",
  STRIPE_PRICE_ID_FOUNDER_MONTHLY: "price_founder_monthly_dummy",
  STRIPE_PRICE_ID_FOUNDER_YEARLY: "price_founder_yearly_dummy",
  ANSWEL_WEB_APP_URL: "https://app.example.com",
} as const;
const ENV_KEYS = [...(Object.keys(ENV) as Array<keyof typeof ENV>), "RESEND_API_KEY"] as const;

let t: ReturnType<typeof convexTest>;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) previousEnv[key] = process.env[key];
  Object.assign(process.env, ENV);
  delete process.env.RESEND_API_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) delete process.env[key];
    else process.env[key] = previousEnv[key];
  }
  vi.useRealTimers();
});

async function seedTrial(name = "Lumen") {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name, createdAt: now });
    for (const role of ["owner", "admin", "agent"] as const) {
      const userId = await ctx.db.insert("users", {
        email: `${role}@${name.toLowerCase()}.example`,
        workspaceId,
        role: role === "agent" ? "agent" : "admin",
        createdAt: now,
      });
      await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    }
    const subscriptionId = await startWorkspaceTrial(ctx, workspaceId, now);
    const row = await ctx.db.get(subscriptionId);
    return { workspaceId, subscriptionId, trialEndsAt: row!.trialEndsAt };
  });
}

async function trialEndingJobs(workspaceId?: Id<"workspaces">) {
  const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return jobs.filter(
    (job) =>
      job.name.includes("sendTrialEndingReminder") &&
      (workspaceId === undefined || (job.args[0] as { workspaceId: string }).workspaceId === workspaceId)
  );
}

const runLifecycle = () => t.mutation(internal.billing.subscriptions.runLifecycle, {});

describe("trial ending in 3 days", () => {
  it("is scheduled once, 3 days before the end of the trial", async () => {
    vi.useFakeTimers();
    const seed = await seedTrial();

    vi.setSystemTime(seed.trialEndsAt - 3 * DAY_MS - 60_000);
    await runLifecycle();
    expect(await trialEndingJobs()).toHaveLength(0);

    vi.setSystemTime(seed.trialEndsAt - 3 * DAY_MS + 60 * 60 * 1000);
    await runLifecycle();
    expect(await trialEndingJobs(seed.workspaceId)).toHaveLength(1);
    const row = await t.run((ctx) => ctx.db.get(seed.subscriptionId));
    expect(row?.trialEndingReminderSentAt).toBe(Date.now());

    // Later passes of the hourly job, and the day before the end: nothing more
    await runLifecycle();
    vi.setSystemTime(seed.trialEndsAt - DAY_MS - 60_000);
    await runLifecycle();
    expect(await trialEndingJobs(seed.workspaceId)).toHaveLength(1);
  });

  it("is not sent to a workspace that subscribed or whose trial is about to end", async () => {
    vi.useFakeTimers();
    const subscribed = await seedTrial("Paid");
    await t.run((ctx) => ctx.db.patch(subscribed.subscriptionId, { status: "active" }));
    const late = await seedTrial("Late");
    // Less than a day left when the job first sees it (e.g. right after the deploy)
    await t.run((ctx) =>
      ctx.db.patch(late.subscriptionId, { trialEndsAt: Date.now() + DAY_MS - 60_000 })
    );

    vi.setSystemTime(subscribed.trialEndsAt - 2 * DAY_MS);
    await runLifecycle();
    expect(await trialEndingJobs(subscribed.workspaceId)).toHaveLength(0);
    expect(await trialEndingJobs(late.workspaceId)).toHaveLength(0);
  });

  it("goes to the owner and admins only, with the founder price while it is open", async () => {
    const seed = await seedTrial();
    const context = await t.query(internal.billing.subscriptions.getTrialEndingContext, {
      workspaceId: seed.workspaceId,
    });
    expect(context).toMatchObject({
      workspaceName: "Lumen",
      trialEndsAt: seed.trialEndsAt,
      stillTrialing: true,
    });
    expect([...context!.recipients].sort()).toEqual(["admin@lumen.example", "owner@lumen.example"]);
    // The founder window closes on 2027-01-01 UTC
    expect(context!.founderAtCheckout).toBe(Date.now() < Date.UTC(2027, 0, 1));
  });

  it("sends nothing when the workspace subscribed after the e-mail was scheduled", async () => {
    const seed = await seedTrial();
    await t.run((ctx) => ctx.db.patch(seed.subscriptionId, { status: "active" }));
    const result = await t.action(internal.billing.reminders.sendTrialEndingReminder, {
      workspaceId: seed.workspaceId,
    });
    expect(result).toEqual({ sent: 0 });
  });
});

describe("support reply notification to a visitor", () => {
  it("is sent in the customer's name, without answel", async () => {
    const ids = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Lumen", createdAt: now });
      await startWorkspaceTrial(ctx, workspaceId, now);
      const agentId = await ctx.db.insert("users", {
        email: "tom@lumen.example",
        name: "Tom",
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      const visitorId = await ctx.db.insert("visitors", {
        sessionId: "session_1",
        workspaceId,
        email: "sarah@example.com",
        currentUrl: "https://lumen.app/pricing",
        createdAt: now,
      });
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("messages", {
        conversationId,
        senderId: visitorId,
        senderType: "visitor",
        content: "Is SSO included?",
        createdAt: now - 1000,
      });
      const messageId = await ctx.db.insert("messages", {
        conversationId,
        senderId: agentId,
        senderType: "agent",
        content: "Yes, in the Team plan.",
        createdAt: now,
      });
      return { conversationId, messageId, now };
    });

    await t.mutation(internal.notifications.emitters.chat.notifyNewMessage, {
      conversationId: ids.conversationId,
      messageContent: "Yes, in the Team plan.",
      senderType: "agent",
      messageId: ids.messageId,
      sentAt: ids.now,
      channel: "chat",
      mode: "send_visitor_email",
    });

    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    const emails = jobs.filter((job) => job.name.includes("sendNotificationEmail"));
    expect(emails).toHaveLength(1);
    const args = emails[0]!.args[0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
      fromName: string;
    };
    expect(args).toMatchObject({
      to: "sarah@example.com",
      subject: "New message from Lumen",
      fromName: "Lumen",
    });
    expect(args.html).toContain("Yes, in the Team plan.");
    expect(args.text).toContain("Tom");
    expect(`${args.html}${args.text}`.toLowerCase()).not.toContain("answel");
  });
});
