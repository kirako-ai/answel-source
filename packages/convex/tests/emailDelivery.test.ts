import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import { queueSeriesEmail } from "../convex/emailDelivery";
import { getEmailUsage } from "../convex/billing/emailUsage";
import {
  buildEmailHtml,
  formatFrom,
  includedEmailsPerPeriod,
  normalizeDomain,
  renderVariables,
  resolvePublicHttpBaseUrl,
  workspaceIdFromTags,
} from "../convex/lib/emailDelivery";
import { detectEmailLanguage, resolveEmailLanguage } from "@answel/types";

/** Campaign and series e-mails (#25): sending, unsubscribe, bounces, credits, domains. */

type SentEmail = {
  from: string;
  to: string;
  subject: string;
  html: string;
  headers: Record<string, string>;
  tags: Array<{ name: string; value: string }>;
};

type SesRequest = { method: string; path: string; body: Record<string, any> };

const sesMock = {
  // E-mails sent through SES, in the shape the code builds them
  sent: [] as Array<SentEmail & { tenant?: string }>,
  requests: [] as SesRequest[],
  throttleNext: 0,
  dailyQuotaNext: 0,
  identityStatus: "PENDING",
};

function sesJson(body: unknown, status = 200, errorType?: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...(errorType ? { "x-amzn-ErrorType": errorType } : {}),
    },
  });
}

/** Fake of the SES v2 API, behind the global fetch that aws4fetch calls. */
async function fakeSes(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = input instanceof Request ? input : new Request(input, init);
  const url = new URL(request.url);
  if (!url.hostname.endsWith(".amazonaws.com")) {
    return new Response("unexpected request", { status: 500 });
  }
  expect(request.headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 /);
  const text = await request.text();
  const body = text ? JSON.parse(text) : {};
  sesMock.requests.push({ method: request.method, path: url.pathname, body });

  if (request.method === "POST" && url.pathname === "/v2/email/outbound-emails") {
    if (sesMock.throttleNext > 0) {
      sesMock.throttleNext -= 1;
      return sesJson({ message: "Maximum sending rate exceeded." }, 429, "TooManyRequestsException");
    }
    if (sesMock.dailyQuotaNext > 0) {
      sesMock.dailyQuotaNext -= 1;
      return sesJson({ message: "Daily message quota exceeded." }, 400, "ThrottlingException");
    }
    const simple = body.Content.Simple;
    sesMock.sent.push({
      from: body.FromEmailAddress,
      to: body.Destination.ToAddresses[0],
      subject: simple.Subject.Data,
      html: simple.Body.Html.Data,
      headers: Object.fromEntries(
        (simple.Headers as Array<{ Name: string; Value: string }>).map((h) => [h.Name, h.Value])
      ),
      tags: (body.EmailTags as Array<{ Name: string; Value: string }>).map((tag) => ({
        name: tag.Name,
        value: tag.Value,
      })),
      tenant: body.TenantName,
    });
    return sesJson({ MessageId: `msg_${sesMock.sent.length}` });
  }
  if (request.method === "POST" && url.pathname === "/v2/email/identities") {
    return sesJson({
      IdentityType: "DOMAIN",
      VerifiedForSendingStatus: false,
      DkimAttributes: { Status: "PENDING", Tokens: ["tok1", "tok2", "tok3"] },
    });
  }
  if (request.method === "GET" && url.pathname.startsWith("/v2/email/identities/")) {
    return sesJson({
      VerificationStatus: sesMock.identityStatus,
      DkimAttributes: { Status: sesMock.identityStatus, Tokens: ["tok1", "tok2", "tok3"] },
    });
  }
  return sesJson({});
}

const modules = import.meta.glob("../convex/**/*.ts");

const ENV_KEYS = [
  "STRIPE_SECRET_KEY",
  "SES_REGION",
  "SES_ACCOUNT_ID",
  "SES_ACCESS_KEY_ID",
  "SES_SECRET_ACCESS_KEY",
  "SES_CONFIGURATION_SET",
  "SES_EVENTS_SECRET",
  "CONVEX_SITE_URL",
  "ANSWEL_PUBLIC_API_URL",
  "CUSTOM_AUTH_SITE_URL",
] as const;
const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  delete process.env.STRIPE_SECRET_KEY;
  process.env.SES_REGION = "us-east-1";
  process.env.SES_ACCOUNT_ID = "123456789012";
  process.env.SES_ACCESS_KEY_ID = "AKIATESTDUMMY";
  process.env.SES_SECRET_ACCESS_KEY = "test-secret-dummy";
  process.env.SES_CONFIGURATION_SET = "answel-campaigns";
  process.env.SES_EVENTS_SECRET = "test-events-secret";
  process.env.CONVEX_SITE_URL = "https://test.convex.site";
  delete process.env.ANSWEL_PUBLIC_API_URL;
  delete process.env.CUSTOM_AUTH_SITE_URL;
  sesMock.sent.length = 0;
  sesMock.requests.length = 0;
  sesMock.throttleNext = 0;
  sesMock.dailyQuotaNext = 0;
  sesMock.identityStatus = "PENDING";
  vi.spyOn(globalThis, "fetch").mockImplementation(fakeSes);
  // Scheduled functions are timers: fake them from the start so that tests can run them
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previousEnv[key];
    }
  }
});

type Seed = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  sessionId: Id<"authSessions">;
};

async function seed(options: { verified?: boolean; trial?: boolean } = {}): Promise<Seed> {
  const { verified = true, trial = false } = options;
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    if (trial) {
      await startWorkspaceTrial(ctx, workspaceId, now);
    }
    const userId = await ctx.db.insert("users", {
      email: "admin@acme.test",
      workspaceId,
      role: "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role: "admin", createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    await ctx.db.insert("emailSendingDomains", {
      workspaceId,
      domain: "acme.test",
      status: verified ? "verified" : "pending",
      records: [],
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("emailSenders", {
      workspaceId,
      fromName: "Acme",
      fromEmail: "hello@acme.test",
      updatedAt: now,
    });
    return { workspaceId, userId, sessionId };
  });
}

function asAdmin(s: Seed) {
  return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
}

async function addVisitors(workspaceId: Id<"workspaces">, emails: Array<string | undefined>) {
  return await t.run(async (ctx) => {
    const ids: Id<"visitors">[] = [];
    for (const [index, email] of emails.entries()) {
      ids.push(
        await ctx.db.insert("visitors", {
          sessionId: `session_${index}`,
          workspaceId,
          email,
          name: index === 0 ? "Ada <script>" : undefined,
          createdAt: Date.now(),
        })
      );
    }
    return ids;
  });
}

async function createCampaign(s: Seed, content = "<p>Hello {{user.name}}</p>") {
  return await asAdmin(s).mutation(api.emailCampaigns.create, {
    workspaceId: s.workspaceId,
    name: "Launch",
    subject: "News for {{user.name}}",
    content,
  });
}

async function runScheduled() {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

describe("helpers", () => {
  it("escapes variable values in HTML but not in the subject", () => {
    const visitor = { name: "Ada <b>", customAttributes: { plan: "Pro & co" } };
    expect(renderVariables("<p>{{user.name}} {{user.plan}}</p>", visitor, true)).toBe(
      "<p>Ada &lt;b&gt; Pro &amp; co</p>"
    );
    expect(renderVariables("Hi {{ user.name }}", visitor, false)).toBe("Hi Ada <b>");
  });

  it("supports fallback values and removes orphan spaces/commas when a variable is empty", () => {
    const emptyVisitor = { name: undefined, email: "bob@example.com" };
    const blankVisitor = { name: "   ", email: "bob@example.com" };
    const namedVisitor = { name: "Ada", customAttributes: { plan: "Pro" } };

    // Fallback syntax
    expect(renderVariables("<p>Bonjour {{user.name|ami}},</p>", emptyVisitor, true)).toBe(
      "<p>Bonjour ami,</p>"
    );
    expect(renderVariables("<p>Hello {{ user.name | there & friends }},</p>", blankVisitor, true)).toBe(
      "<p>Hello there &amp; friends,</p>"
    );
    expect(renderVariables("<p>Hello {{user.name|there}},</p>", namedVisitor, true)).toBe(
      "<p>Hello Ada,</p>"
    );
    expect(renderVariables("Plan: {{user.plan|Free}}", emptyVisitor, false)).toBe("Plan: Free");
    expect(renderVariables("Plan: {{user.plan|Free}}", namedVisitor, false)).toBe("Plan: Pro");

    // Without fallback: no orphan space or comma, while preserving unrelated punctuation
    expect(renderVariables("<p>Bonjour {{user.name}},</p>", emptyVisitor, true)).toBe(
      "<p>Bonjour,</p>"
    );
    expect(renderVariables("<p>Hello {{user.name}},</p>", blankVisitor, true)).toBe(
      "<p>Hello,</p>"
    );
    expect(renderVariables("<p>{{user.name}}, bienvenue !</p>", emptyVisitor, true)).toBe(
      "<p>bienvenue !</p>"
    );
    expect(renderVariables("Hi, {{user.name}}, welcome", emptyVisitor, false)).toBe("Hi, welcome");
    expect(renderVariables("<p>Hello {{user.name}}</p>", emptyVisitor, true)).toBe("<p>Hello</p>");
    expect(renderVariables("Welcome {{user.name}} to Acme", emptyVisitor, false)).toBe(
      "Welcome to Acme"
    );
    expect(
      renderVariables("<p>Bonjour {{user.name}}, prix : 10 € !</p>", emptyVisitor, true)
    ).toBe("<p>Bonjour, prix : 10 € !</p>");
  });

  it("detects campaign language and localizes the unsubscribe footer", () => {
    expect(
      detectEmailLanguage("Nouvelles de notre équipe", "<p>Bonjour {{user.name}}, merci pour votre confiance.</p>")
    ).toBe("fr");
    expect(
      detectEmailLanguage("Novedades para ti", "<p>Hola {{user.name}}, gracias por usar nuestra cuenta.</p>")
    ).toBe("es");
    expect(
      detectEmailLanguage("Neuigkeiten für Sie", "<p>Hallo {{user.name}}, vielen Dank für Ihre Nachricht.</p>")
    ).toBe("de");
    expect(
      detectEmailLanguage("Product update", "<p>Hello {{user.name}}, thanks for using our service.</p>")
    ).toBe("en");
    expect(resolveEmailLanguage("de", "Hello", "<p>English body</p>")).toBe("de");

    const frHtml = buildEmailHtml({
      bodyHtml: "<p>Bonjour</p>",
      workspaceName: "Kirako",
      unsubscribeUrl: "https://api.answel.com/email/unsubscribe?token=eut_1&lang=fr",
      language: "fr",
    });
    expect(frHtml).toContain('<html lang="fr">');
    expect(frHtml).toContain("Vous avez reçu cet e-mail de Kirako.");
    expect(frHtml).toContain(">Se désinscrire</a>");

    const esHtml = buildEmailHtml({
      bodyHtml: "<p>Hola</p>",
      workspaceName: "Kirako",
      unsubscribeUrl: "https://api.answel.com/email/unsubscribe?token=eut_1&lang=es",
      language: "es",
    });
    expect(esHtml).toContain("Has recibido este correo de Kirako.");
    expect(esHtml).toContain(">Darse de baja</a>");

    const deHtml = buildEmailHtml({
      bodyHtml: "<p>Hallo</p>",
      workspaceName: "Kirako",
      unsubscribeUrl: "https://api.answel.com/email/unsubscribe?token=eut_1&lang=de",
      language: "de",
    });
    expect(deHtml).toContain("Sie haben diese E-Mail von Kirako erhalten.");
    expect(deHtml).toContain(">Abmelden</a>");
  });

  it("prefers custom public API domain over convex.site for public HTTP base URL", () => {
    expect(
      resolvePublicHttpBaseUrl({
        publicApiUrl: "https://api.answel.com/",
        customAuthSiteUrl: "https://auth.answel.com",
        convexSiteUrl: "https://test.convex.site",
      })
    ).toBe("https://api.answel.com");
    expect(
      resolvePublicHttpBaseUrl({
        customAuthSiteUrl: "https://api.answel.com",
        convexSiteUrl: "https://test.convex.site",
      })
    ).toBe("https://api.answel.com");
    expect(
      resolvePublicHttpBaseUrl({
        convexSiteUrl: "https://test.convex.site",
      })
    ).toBe("https://test.convex.site");
  });

  it("adds the unsubscribe footer", () => {
    const html = buildEmailHtml({
      bodyHtml: "<p>Body</p>",
      workspaceName: "Acme & Co",
      unsubscribeUrl: "https://x.convex.site/email/unsubscribe?token=eut_1",
    });
    expect(html).toContain("Acme &amp; Co");
    expect(html).toContain('href="https://x.convex.site/email/unsubscribe?token=eut_1"');
  });

  it("includes 500 e-mails during a trial without a card, 10,000 otherwise", () => {
    expect(includedEmailsPerPeriod(null)).toBe(10_000);
    expect(includedEmailsPerPeriod({ status: "trialing", stripeSubscriptionId: undefined })).toBe(500);
    expect(includedEmailsPerPeriod({ status: "trialing", stripeSubscriptionId: "sub_1" })).toBe(10_000);
    expect(includedEmailsPerPeriod({ status: "active", stripeSubscriptionId: "sub_1" })).toBe(10_000);
  });

  it("reads the workspace tag in both webhook forms and validates domains", () => {
    expect(workspaceIdFromTags({ workspace_id: ["ws1"], "ses:from-domain": ["acme.test"] })).toBe("ws1");
    expect(workspaceIdFromTags({ workspace_id: "ws2" })).toBe("ws2");
    expect(workspaceIdFromTags(undefined)).toBeNull();
    expect(formatFrom("Acme", "a@acme.test")).toBe('"Acme" <a@acme.test>');
    expect(formatFrom("Café", "a@acme.test")).toBe("=?UTF-8?B?Q2Fmw6k=?= <a@acme.test>");
    expect(normalizeDomain(" Mail.Example.COM. ")).toBe("mail.example.com");
    expect(normalizeDomain("https://example.com")).toBeNull();
    expect(normalizeDomain("localhost")).toBeNull();
  });
});

describe("campaign sending", () => {
  it("sends once per address, skips unsubscribed addresses, with unsubscribe link and headers", async () => {
    const s = await seed();
    await addVisitors(s.workspaceId, [
      "ada@example.com",
      "ADA@example.com ",
      "gone@example.com",
      undefined,
      "bob@example.com",
    ]);
    await t.run(async (ctx) => {
      await ctx.db.insert("emailSuppressions", {
        workspaceId: s.workspaceId,
        email: "gone@example.com",
        reason: "unsubscribed",
        createdAt: Date.now(),
      });
    });
    const campaignId = await createCampaign(s);

    const result = await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    expect(result.recipientCount).toBe(2);
    await runScheduled();

    const batch = sesMock.sent;
    expect(batch.map((email) => email.to).sort()).toEqual(["ada@example.com", "bob@example.com"]);
    const ada = batch.find((email) => email.to === "ada@example.com")!;
    expect(ada.from).toBe('"Acme" <hello@acme.test>');
    expect(ada.subject).toBe("News for Ada <script>");
    expect(ada.html).toContain("Hello Ada &lt;script&gt;");
    expect(ada.html).toMatch(/https:\/\/test\.convex\.site\/email\/unsubscribe\?token=eut_[a-f0-9]{48}&amp;r=/);
    expect(ada.headers["List-Unsubscribe"]).toMatch(/^<https:\/\/test\.convex\.site\/email\/unsubscribe\?token=eut_/);
    expect(ada.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(ada.tags).toEqual([{ name: "workspace_id", value: String(s.workspaceId) }]);
    expect(ada.tenant).toBe(`answel-${s.workspaceId}`);
    expect(
      sesMock.requests.find((request) => request.path === "/v2/email/outbound-emails")?.body
        .ConfigurationSetName
    ).toBe("answel-campaigns");

    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats).toMatchObject({ total: 2, pending: 0, sent: 2, failed: 0, skipped: 0 });
    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });
    expect(campaign?.status).toBe("sent");
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count).toBe(2);
  });

  it("uses ANSWEL_PUBLIC_API_URL for unsubscribe link & header, localizes French footer, and cleans empty name", async () => {
    process.env.ANSWEL_PUBLIC_API_URL = "https://api.answel.com";
    const s = await seed();
    await addVisitors(s.workspaceId, ["ada@example.com", "bob@example.com"]);
    const campaignId = await asAdmin(s).mutation(api.emailCampaigns.create, {
      workspaceId: s.workspaceId,
      name: "Campagne FR",
      subject: "Bonjour {{user.name}}, nos nouveautés",
      content: "<p>Bonjour {{user.name}}, merci pour votre confiance.</p>",
    });

    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    const bob = sesMock.sent.find((email) => email.to === "bob@example.com")!;
    expect(bob.subject).toBe("Bonjour, nos nouveautés");
    expect(bob.html).toContain("<p>Bonjour, merci pour votre confiance.</p>");
    expect(bob.html).toContain("Vous avez reçu cet e-mail de Acme.");
    expect(bob.html).toContain(">Se désinscrire</a>");
    expect(bob.html).toMatch(
      /https:\/\/api\.answel\.com\/email\/unsubscribe\?token=eut_[a-f0-9]{48}&amp;r=[^&]+&amp;lang=fr/
    );
    expect(bob.headers["List-Unsubscribe"]).toMatch(
      /^<https:\/\/api\.answel\.com\/email\/unsubscribe\?token=eut_[a-f0-9]{48}&r=[^&]+&lang=fr>$/
    );

    const path = bob.headers["List-Unsubscribe"]
      .slice(1, -1)
      .replace("https://api.answel.com", "");
    const confirmPage = await t.fetch(path, { method: "GET" });
    expect(confirmPage.status).toBe(200);
    const confirmHtml = await confirmPage.text();
    expect(confirmHtml).toContain('<html lang="fr">');
    expect(confirmHtml).toContain("Ne plus recevoir d'e-mails de Acme ?");
  });

  it("previews send summary with recipient count, sender and remaining credits", async () => {
    const s = await seed({ trial: true });
    await addVisitors(s.workspaceId, [
      "ada@example.com",
      "ADA@example.com",
      "gone@example.com",
      "not-an-email",
      undefined,
      "bob@example.com",
    ]);
    await t.run(async (ctx) => {
      await ctx.db.insert("emailSuppressions", {
        workspaceId: s.workspaceId,
        email: "gone@example.com",
        reason: "unsubscribed",
        createdAt: Date.now(),
      });
    });

    const previewAll = await asAdmin(s).query(api.emailCampaigns.previewSend, {
      workspaceId: s.workspaceId,
    });
    expect(previewAll).toMatchObject({
      recipientCount: 2,
      truncated: false,
      sender: { fromName: "Acme", fromEmail: "hello@acme.test", verified: true },
      credits: { remaining: 500, included: 500, used: 0 },
    });

    const previewFiltered = await asAdmin(s).query(api.emailCampaigns.previewSend, {
      workspaceId: s.workspaceId,
      targeting: {
        type: "group",
        operator: "and",
        conditions: [
          {
            type: "condition",
            property: { source: "system", key: "email" },
            operator: "equals",
            value: "bob@example.com",
          },
        ],
      },
    });
    expect(previewFiltered.recipientCount).toBe(1);
  });

  it("refuses to send without a sender on a verified domain", async () => {
    const s = await seed({ verified: false });
    await addVisitors(s.workspaceId, ["ada@example.com"]);
    const campaignId = await createCampaign(s);
    await expect(
      asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId })
    ).rejects.toThrow("Set up a sender on a verified domain");
  });

  it("refuses a campaign beyond the e-mails of a trial without a card", async () => {
    const s = await seed({ trial: true });
    await addVisitors(s.workspaceId, ["ada@example.com", "bob@example.com"]);
    await t.run(async (ctx) => {
      const usage = await getEmailUsage(ctx, s.workspaceId);
      await ctx.db.insert("emailUsagePeriods", {
        workspaceId: s.workspaceId,
        periodStart: usage.periodStart,
        periodEnd: usage.periodEnd,
        count: 499,
        updatedAt: Date.now(),
      });
    });
    const campaignId = await createCampaign(s);
    await expect(
      asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId })
    ).rejects.toThrow(
      "This campaign would send 2 e-mails, but only 1 are left this period (1 missing). Subscribe to send more."
    );
  });

  it("retries a rate-limited batch", async () => {
    const s = await seed();
    await addVisitors(s.workspaceId, ["ada@example.com"]);
    const campaignId = await createCampaign(s);
    sesMock.throttleNext = 1;
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    expect(sesMock.sent).toHaveLength(1);
    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats).toMatchObject({ sent: 1, pending: 0 });
  });

  it("waits 10 minutes before retrying when the SES daily quota is used up", async () => {
    const s = await seed();
    await addVisitors(s.workspaceId, ["ada@example.com"]);
    const campaignId = await createCampaign(s);
    sesMock.dailyQuotaNext = 1;
    const start = Date.now();
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    expect(sesMock.sent).toHaveLength(1);
    expect(Date.now() - start).toBeGreaterThanOrEqual(10 * 60 * 1000);
    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats).toMatchObject({ sent: 1, pending: 0, failed: 0 });
  });

  it("pauses the campaign when the e-mail service is not configured", async () => {
    delete process.env.SES_ACCESS_KEY_ID;
    const s = await seed();
    await addVisitors(s.workspaceId, ["ada@example.com"]);
    const campaignId = await createCampaign(s);
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });
    expect(campaign?.status).toBe("paused");
    expect(campaign?.lastError).toContain("SES");
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count ?? 0).toBe(0);
  });
});

describe("campaign audience in pages (#287)", () => {
  async function addManyVisitors(
    workspaceId: Id<"workspaces">,
    count: number,
    attributes: (index: number) => Record<string, string> | undefined = () => undefined
  ) {
    await t.run(async (ctx) => {
      for (let index = 0; index < count; index += 1) {
        await ctx.db.insert("visitors", {
          sessionId: `bulk_${index}`,
          workspaceId,
          email: `user${index}@example.com`,
          customAttributes: attributes(index),
          createdAt: Date.now(),
        });
      }
    });
  }

  async function recipientRows(campaignId: Id<"emailCampaigns">) {
    return await t.run(async (ctx) =>
      ctx.db
        .query("emailCampaignRecipients")
        .withIndex("by_campaign", (q) => q.eq("campaignId", campaignId))
        .collect()
    );
  }

  it("sends a small targeted audience from a workspace of more than 5,000 contacts", async () => {
    const s = await seed();
    await addManyVisitors(s.workspaceId, 5_100, (index) =>
      index % 2_000 === 7 ? { plan: "pro" } : { plan: "free" }
    );
    const campaignId = await createCampaign(s);
    await asAdmin(s).mutation(api.emailCampaigns.update, {
      id: campaignId,
      targeting: {
        type: "condition",
        property: { source: "custom", key: "plan" },
        operator: "equals",
        value: "pro",
      },
    });

    const result = await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    expect(result.preparing).toBe(true);
    await runScheduled();

    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });
    expect(campaign).toMatchObject({ status: "sent", recipientCount: 3 });
    expect(campaign?.audienceBuild).toBeUndefined();
    expect(sesMock.sent.map((email) => email.to).sort()).toEqual([
      "user2007@example.com",
      "user4007@example.com",
      "user7@example.com",
    ]);
    // 5,100 visitors to insert: slow in convex-test when the machine is busy
  }, 120_000);

  it("sends a large audience in batches, once per address, with the counts of the audience", async () => {
    const s = await seed();
    await addManyVisitors(s.workspaceId, 450);
    await t.run(async (ctx) => {
      // The same address on two pages, in two spellings
      await ctx.db.insert("visitors", {
        sessionId: "dup",
        workspaceId: s.workspaceId,
        email: " USER10@example.com",
        createdAt: Date.now(),
      });
    });
    const campaignId = await createCampaign(s);
    sesMock.throttleNext = 4;

    const result = await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    expect(result).toEqual({ recipientCount: 0, preparing: true });
    // The campaign is not sending until its whole audience is known
    expect((await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId }))?.status).toBe(
      "draft"
    );
    await runScheduled();

    expect(sesMock.sent).toHaveLength(450);
    expect(new Set(sesMock.sent.map((email) => email.to)).size).toBe(450);
    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats).toMatchObject({ total: 450, pending: 0, sent: 450, failed: 0, skipped: 0 });
    expect((await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId }))?.status).toBe(
      "sent"
    );
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count).toBe(450);
  });

  it("takes up a stalled build where it stopped, without a duplicate recipient", async () => {
    const s = await seed();
    await addManyVisitors(s.workspaceId, 450);
    const campaignId = await createCampaign(s);

    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    // The step that follows the first page is lost
    await t.run(async (ctx) => {
      const scheduled = await ctx.db.system.query("_scheduled_functions").collect();
      for (const entry of scheduled) {
        await ctx.scheduler.cancel(entry._id);
      }
    });
    const afterFirstPage = await recipientRows(campaignId);
    expect(afterFirstPage.length).toBeGreaterThan(0);
    expect(afterFirstPage.length).toBeLessThan(450);

    // Still moving: left alone. Then stalled: taken up again.
    await expect(
      asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId })
    ).rejects.toThrow("being prepared");
    await expect(
      asAdmin(s).mutation(api.emailCampaigns.update, { id: campaignId, name: "Other" })
    ).rejects.toThrow("being prepared");
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    const rows = await recipientRows(campaignId);
    expect(rows).toHaveLength(450);
    expect(new Set(rows.map((row) => row.emailKey)).size).toBe(450);
    expect(sesMock.sent).toHaveLength(450);
    expect(new Set(sesMock.sent.map((email) => email.to)).size).toBe(450);
  });

  it("refuses a large audience that exceeds the e-mails left, without sending or keeping recipients", async () => {
    const s = await seed({ trial: true });
    await addManyVisitors(s.workspaceId, 700);
    await t.run(async (ctx) => {
      const usage = await getEmailUsage(ctx, s.workspaceId);
      await ctx.db.insert("emailUsagePeriods", {
        workspaceId: s.workspaceId,
        periodStart: usage.periodStart,
        periodEnd: usage.periodEnd,
        count: 100,
        updatedAt: Date.now(),
      });
    });
    const campaignId = await createCampaign(s);

    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });
    expect(campaign?.status).toBe("draft");
    expect(campaign?.audienceBuild).toBeUndefined();
    expect(campaign?.lastError).toBe(
      "This campaign would send more than 400 e-mails, but only 400 are left this period. Subscribe to send more."
    );
    expect(await recipientRows(campaignId)).toHaveLength(0);
    expect(sesMock.sent).toHaveLength(0);
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count).toBe(100);
  });

  it("counts the whole audience before refusing it when the last page is the one that exceeds", async () => {
    const s = await seed({ trial: true });
    await addManyVisitors(s.workspaceId, 450);
    await t.run(async (ctx) => {
      const usage = await getEmailUsage(ctx, s.workspaceId);
      await ctx.db.insert("emailUsagePeriods", {
        workspaceId: s.workspaceId,
        periodStart: usage.periodStart,
        periodEnd: usage.periodEnd,
        count: 100,
        updatedAt: Date.now(),
      });
    });
    const campaignId = await createCampaign(s);
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();
    expect((await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId }))?.lastError).toBe(
      "This campaign would send 450 e-mails, but only 400 are left this period (50 missing). Subscribe to send more."
    );
  });

  it("sends an audience that fits the e-mails left exactly", async () => {
    const s = await seed({ trial: true });
    await addManyVisitors(s.workspaceId, 450);
    await t.run(async (ctx) => {
      const usage = await getEmailUsage(ctx, s.workspaceId);
      await ctx.db.insert("emailUsagePeriods", {
        workspaceId: s.workspaceId,
        periodStart: usage.periodStart,
        periodEnd: usage.periodEnd,
        count: 50,
        updatedAt: Date.now(),
      });
    });
    const campaignId = await createCampaign(s);

    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    expect(sesMock.sent).toHaveLength(450);
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count).toBe(500);
  });

  it("deletes the recipients of a large campaign in batches when it is removed", async () => {
    const s = await seed();
    await addManyVisitors(s.workspaceId, 450);
    const campaignId = await createCampaign(s);
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();
    expect(await recipientRows(campaignId)).toHaveLength(450);

    await asAdmin(s).mutation(api.emailCampaigns.remove, { id: campaignId });
    await runScheduled();
    expect(await asAdmin(s).query(api.emailCampaigns.list, { workspaceId: s.workspaceId })).toEqual([]);
    expect(await recipientRows(campaignId)).toHaveLength(0);
  });
});

describe("resume after an interrupted batch (#296)", () => {
  async function recipients(campaignId: Id<"emailCampaigns">) {
    return await t.run(async (ctx) =>
      ctx.db
        .query("emailCampaignRecipients")
        .withIndex("by_campaign", (q) => q.eq("campaignId", campaignId))
        .collect()
    );
  }

  /** Sends 15 e-mails' worth of audience, then stops the action of the first batch after it was claimed. */
  async function interruptFirstBatch() {
    const s = await seed();
    await addVisitors(
      s.workspaceId,
      Array.from({ length: 15 }, (_, index) => `user${index}@example.com`)
    );
    const campaignId = await createCampaign(s);
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    // The first processing step is lost after the batch is claimed: SES may have been called,
    // the result is never recorded
    await t.run(async (ctx) => {
      for (const entry of await ctx.db.system.query("_scheduled_functions").collect()) {
        await ctx.scheduler.cancel(entry._id);
      }
    });
    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });
    const claim = await t.mutation(internal.emailDelivery.claimCampaignBatch, {
      campaignId,
      run: campaign!.sendRun!,
    });
    expect(claim.kind).toBe("batch");
    const inFlight = (await recipients(campaignId)).filter((row) => row.status === "sending");
    expect(inFlight).toHaveLength(10);
    expect(inFlight.every((row) => typeof row.sendingAt === "number")).toBe(true);
    return { s, campaignId, inFlight };
  }

  it("does not send again the recipients of a batch stopped before its result, and sends the rest", async () => {
    const { s, campaignId, inFlight } = await interruptFirstBatch();
    expect(sesMock.sent).toHaveLength(0);

    await asAdmin(s).mutation(api.emailCampaigns.pause, { id: campaignId });
    await asAdmin(s).mutation(api.emailCampaigns.resume, { id: campaignId });
    await runScheduled();

    // Only the 5 recipients that were never claimed go out
    expect(sesMock.sent).toHaveLength(5);
    const inFlightEmails = new Set(inFlight.map((row) => row.email));
    expect(sesMock.sent.some((email) => inFlightEmails.has(email.to))).toBe(false);
    const rows = await recipients(campaignId);
    expect(rows.filter((row) => row.status === "sent")).toHaveLength(5);
    const settled = rows.filter((row) => row.status === "failed");
    expect(settled).toHaveLength(10);
    expect(settled[0]?.error).toContain("not sent again");

    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats).toMatchObject({ total: 15, sent: 5, failed: 10, pending: 0 });
    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });
    expect(campaign?.status).toBe("sent");
    // The 10 that may have gone out stay counted in the period
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count).toBe(15);
  });

  it("turns a settled recipient back into sent when its batch was still running", async () => {
    const { s, campaignId, inFlight } = await interruptFirstBatch();
    await asAdmin(s).mutation(api.emailCampaigns.pause, { id: campaignId });
    await asAdmin(s).mutation(api.emailCampaigns.resume, { id: campaignId });
    const campaign = await asAdmin(s).query(api.emailCampaigns.get, { id: campaignId });

    // The result of the first batch arrives after the resume
    await t.mutation(internal.emailDelivery.recordCampaignBatch, {
      campaignId,
      run: campaign!.sendRun! - 1,
      results: inFlight.map((row, index) => ({ recipientId: row._id, messageId: `msg_${index}` })),
    });
    await runScheduled();

    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats).toMatchObject({ total: 15, sent: 15, failed: 0, pending: 0 });
    expect(sesMock.sent).toHaveLength(5);
  });

  it("puts a claimed recipient back to pending when the batch is throttled, so it is tried again", async () => {
    const s = await seed();
    await addVisitors(s.workspaceId, ["ada@example.com"]);
    const campaignId = await createCampaign(s);
    sesMock.throttleNext = 1;
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();

    expect(sesMock.sent).toHaveLength(1);
    expect((await recipients(campaignId)).map((row) => row.status)).toEqual(["sent"]);
  });
});

describe("unsubscribe, bounces and complaints", () => {
  async function sendOneCampaign() {
    const s = await seed();
    await addVisitors(s.workspaceId, ["ada@example.com"]);
    const campaignId = await createCampaign(s);
    await asAdmin(s).mutation(api.emailCampaigns.send, { id: campaignId });
    await runScheduled();
    const unsubscribeUrl = sesMock.sent[0].headers["List-Unsubscribe"].slice(1, -1);
    return { s, campaignId, unsubscribeUrl };
  }

  it("asks for confirmation on GET, unsubscribes on POST, and the next campaign skips the address", async () => {
    const { s, campaignId, unsubscribeUrl } = await sendOneCampaign();
    const path = unsubscribeUrl.replace("https://test.convex.site", "");

    const page = await t.fetch(path, { method: "GET" });
    expect(page.status).toBe(200);
    const pageHtml = await page.text();
    expect(pageHtml).toContain("<form method=\"post\"");
    expect(
      await t.run(async (ctx) => await ctx.db.query("emailSuppressions").collect())
    ).toHaveLength(0);

    const done = await t.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    });
    expect(done.status).toBe(200);
    expect(await done.text()).toContain("You are unsubscribed");

    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats.unsubscribed).toBe(1);

    const secondId = await createCampaign(s);
    const second = await asAdmin(s).mutation(api.emailCampaigns.send, { id: secondId });
    expect(second.recipientCount).toBe(0);
  });

  it("rejects an invalid token", async () => {
    const response = await t.fetch("/email/unsubscribe?token=eut_nope", { method: "POST" });
    expect(response.status).toBe(404);
  });

  it("suppresses an address after a permanent bounce, not after a transient one", async () => {
    const { s, campaignId } = await sendOneCampaign();
    const recipient = await t.run(async (ctx) => await ctx.db.query("emailCampaignRecipients").first());

    await t.mutation(internal.emailDelivery.applyDeliveryEvent, {
      type: "Bounce",
      messageId: recipient!.messageId,
      to: ["ada@example.com"],
      bounceType: "Transient",
    });
    expect(await t.run(async (ctx) => await ctx.db.query("emailSuppressions").collect())).toHaveLength(0);

    await t.mutation(internal.emailDelivery.applyDeliveryEvent, {
      type: "Bounce",
      messageId: recipient!.messageId,
      to: ["ada@example.com"],
      bounceType: "Permanent",
    });
    const suppressions = await t.run(async (ctx) => await ctx.db.query("emailSuppressions").collect());
    expect(suppressions).toMatchObject([{ email: "ada@example.com", reason: "bounced" }]);
    const stats = await asAdmin(s).query(api.emailCampaigns.getStats, { id: campaignId });
    expect(stats.bounced).toBe(1);
  });

  it("suppresses a series address after a complaint sent by EventBridge, with the shared secret", async () => {
    const s = await seed();
    const event = {
      source: "aws.ses",
      "detail-type": "Email Complaint Received",
      detail: {
        eventType: "Complaint",
        mail: {
          messageId: "msg_unknown",
          tags: { workspace_id: [String(s.workspaceId)], "ses:configuration-set": ["answel-campaigns"] },
        },
        complaint: { complainedRecipients: [{ emailAddress: "Carol@Example.com" }] },
      },
    };
    const refused = await t.fetch("/api/email/ses-events", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-answel-ses-secret": "wrong" },
      body: JSON.stringify(event),
    });
    expect(refused.status).toBe(401);

    const accepted = await t.fetch("/api/email/ses-events", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-answel-ses-secret": "test-events-secret" },
      body: JSON.stringify(event),
    });
    expect(accepted.status).toBe(200);
    const suppressions = await t.run(async (ctx) => await ctx.db.query("emailSuppressions").collect());
    expect(suppressions).toMatchObject([
      { workspaceId: s.workspaceId, email: "carol@example.com", reason: "complained" },
    ]);
  });
});

describe("series e-mails", () => {
  it("sends with an unsubscribe link, and skips a suppressed address without failing", async () => {
    const s = await seed();
    const [adaId, goneId] = await addVisitors(s.workspaceId, ["ada@example.com", "gone@example.com"]);
    const outcomes = await t.run(async (ctx) => {
      await ctx.db.insert("emailSuppressions", {
        workspaceId: s.workspaceId,
        email: "gone@example.com",
        reason: "unsubscribed",
        createdAt: Date.now(),
      });
      const ada = (await ctx.db.get(adaId))!;
      const gone = (await ctx.db.get(goneId))!;
      return [
        await queueSeriesEmail(ctx, { workspaceId: s.workspaceId, visitor: ada, subject: "Hi", body: "<p>Welcome</p>" }),
        await queueSeriesEmail(ctx, { workspaceId: s.workspaceId, visitor: gone, subject: "Hi", body: "<p>Welcome</p>" }),
      ];
    });
    expect(outcomes[0]).toEqual({ sent: true });
    expect(outcomes[1]).toMatchObject({ sent: false, skipped: true });
    await runScheduled();

    expect(sesMock.sent).toHaveLength(1);
    expect(sesMock.sent[0]).toMatchObject({ to: "ada@example.com", from: '"Acme" <hello@acme.test>' });
    expect(sesMock.sent[0].headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("tries a throttled series e-mail again instead of dropping it", async () => {
    const s = await seed();
    const [adaId] = await addVisitors(s.workspaceId, ["ada@example.com"]);
    sesMock.throttleNext = 1;
    sesMock.dailyQuotaNext = 1;
    const start = Date.now();
    await t.run(async (ctx) =>
      queueSeriesEmail(ctx, {
        workspaceId: s.workspaceId,
        visitor: (await ctx.db.get(adaId))!,
        subject: "Hi",
        body: "<p>Welcome</p>",
      })
    );
    await runScheduled();

    expect(sesMock.sent).toHaveLength(1);
    expect(Date.now() - start).toBeGreaterThanOrEqual(10 * 60 * 1000);
    const usage = await t.run(async (ctx) => await ctx.db.query("emailUsagePeriods").first());
    expect(usage?.count).toBe(1);
  });

  it("fails the block without a verified sender", async () => {
    const s = await seed({ verified: false });
    const [adaId] = await addVisitors(s.workspaceId, ["ada@example.com"]);
    const outcome = await t.run(async (ctx) =>
      queueSeriesEmail(ctx, {
        workspaceId: s.workspaceId,
        visitor: (await ctx.db.get(adaId))!,
        subject: "Hi",
        body: "<p>Welcome</p>",
      })
    );
    expect(outcome).toMatchObject({ sent: false, skipped: false });
  });
});

describe("sending domains", () => {
  it("adds a domain, shows its records, and accepts a sender once verified", async () => {
    const s = await seed({ verified: false });
    const admin = asAdmin(s);

    const domainId = await admin.action(api.emailDomains.addDomain, {
      workspaceId: s.workspaceId,
      domain: "News.Example.org",
    });
    let settings = await admin.query(api.emailDomains.getSettings, { workspaceId: s.workspaceId });
    const added = settings.domains.find((domain) => domain._id === domainId)!;
    expect(added.domain).toBe("news.example.org");
    expect(added.records.map((record) => record.record)).toEqual(["DKIM", "DKIM", "DKIM", "DMARC"]);
    expect(added.records[0]).toMatchObject({
      type: "CNAME",
      name: "tok1._domainkey.news.example.org",
      value: "tok1.dkim.amazonses.com",
    });
    const tenantAssociations = sesMock.requests
      .filter((request) => request.path === "/v2/email/tenants/resources")
      .map((request) => request.body.ResourceArn);
    expect(tenantAssociations).toEqual([
      "arn:aws:ses:us-east-1:123456789012:identity/news.example.org",
      "arn:aws:ses:us-east-1:123456789012:configuration-set/answel-campaigns",
    ]);

    await expect(
      admin.mutation(api.emailDomains.setSender, {
        workspaceId: s.workspaceId,
        fromName: "News",
        fromEmail: "hi@news.example.org",
      })
    ).rejects.toThrow("must be on a verified domain");

    sesMock.identityStatus = "SUCCESS";
    const status = await admin.action(api.emailDomains.verifyDomain, {
      workspaceId: s.workspaceId,
      domainId,
    });
    expect(status).toBe("verified");
    await admin.mutation(api.emailDomains.setSender, {
      workspaceId: s.workspaceId,
      fromName: "News",
      fromEmail: "Hi@News.example.org",
    });
    settings = await admin.query(api.emailDomains.getSettings, { workspaceId: s.workspaceId });
    expect(settings.sender).toEqual({ fromName: "News", fromEmail: "hi@news.example.org", verified: true });
  });

  it("refuses a domain already used by another workspace", async () => {
    const first = await seed();
    const second = await seed();
    await asAdmin(first).action(api.emailDomains.addDomain, {
      workspaceId: first.workspaceId,
      domain: "shared.example",
    });
    await expect(
      asAdmin(second).action(api.emailDomains.addDomain, {
        workspaceId: second.workspaceId,
        domain: "shared.example",
      })
    ).rejects.toThrow("already used by another workspace");
  });
});
