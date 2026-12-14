import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { computeSvixSignature, verifySvixSignature } from "../convex/lib/resendWebhook";

const modules = import.meta.glob("../convex/**/*.ts");

// Dummy values: no request ever reaches Resend, `fetch` is stubbed.
const INBOUND_SECRET = `whsec_${btoa("inbound-secret-for-tests")}`;
const STATUS_SECRET = `whsec_${btoa("status-secret-for-tests")}`;
const FORWARDING_ADDRESS = "inbox-test1234@mail.answel.com";
const ENV = {
  RESEND_INBOUND_WEBHOOK_SECRET: INBOUND_SECRET,
  RESEND_WEBHOOK_SECRET: STATUS_SECRET,
  RESEND_INBOUND_API_KEY: "re_inbound_dummy",
} as const;
const ENV_KEYS = [...Object.keys(ENV), "ENFORCE_WEBHOOK_SIGNATURES", "RESEND_API_KEY"];

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;
const previousEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    previousEnv[key] = process.env[key];
  }
  Object.assign(process.env, ENV);
  delete process.env.ENFORCE_WEBHOOK_SIGNATURES;
  delete process.env.RESEND_API_KEY;
  // Keeps the notification jobs scheduled by the mutations from running during the tests.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  t = convexTest(schema, modules);
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (previousEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = previousEnv[key];
    }
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function seedEmailConfig(enabled = true): Promise<Id<"workspaces">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await ctx.db.insert("emailConfigs", {
      workspaceId,
      forwardingAddress: FORWARDING_ADDRESS,
      enabled,
      createdAt: now,
      updatedAt: now,
    });
    return workspaceId;
  });
}

function receivedEvent(emailId: string, overrides: Record<string, unknown> = {}) {
  return {
    type: "email.received",
    created_at: new Date().toISOString(),
    data: {
      email_id: emailId,
      created_at: new Date().toISOString(),
      from: "customer@example.com",
      to: [FORWARDING_ADDRESS],
      cc: [],
      bcc: [],
      received_for: [FORWARDING_ADDRESS],
      message_id: `<${emailId}@example.com>`,
      subject: "Need help",
      attachments: [],
      ...overrides,
    },
  };
}

async function postSigned(path: string, payload: unknown, secret: string) {
  const body = JSON.stringify(payload);
  const id = `msg_${Math.random().toString(36).slice(2)}`;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await computeSvixSignature(secret, id, timestamp, body);
  return await t.fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    },
    body,
  });
}

type StubbedEmail = {
  id: string;
  from?: string;
  subject?: string;
  text?: string | null;
  html?: string | null;
  headers?: Record<string, string>;
  message_id?: string;
  attachments?: Array<{
    id: string;
    filename: string;
    content_type: string;
    size: number;
    download_url: string;
  }>;
  status?: number;
};

function stubResendApi(emails: StubbedEmail[]): string[] {
  const requests: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requests.push(url);
    const auth = new Headers(init?.headers).get("Authorization");
    const parsed = new URL(url);
    if (parsed.hostname === "files.example.com") {
      return new Response(new Blob(["file-content"]), { status: 200 });
    }
    if (auth !== `Bearer ${ENV.RESEND_INBOUND_API_KEY}`) {
      return new Response("{}", { status: 401 });
    }
    for (const email of emails) {
      const base = `/emails/receiving/${email.id}`;
      if (parsed.pathname === base) {
        if (email.status) {
          return new Response("{}", { status: email.status });
        }
        return Response.json({
          object: "email",
          id: email.id,
          to: [FORWARDING_ADDRESS],
          from: email.from ?? "Customer <customer@example.com>",
          subject: email.subject ?? "Need help",
          text: email.text === undefined ? "Plain body" : email.text,
          html: email.html === undefined ? "<p>Hello, I need help</p>" : email.html,
          headers: email.headers ?? {},
          message_id: email.message_id ?? `<${email.id}@example.com>`,
          attachments: [],
        });
      }
      if (parsed.pathname === `${base}/attachments`) {
        return Response.json({ object: "list", has_more: false, data: email.attachments ?? [] });
      }
    }
    return new Response("{}", { status: 404 });
  });
  return requests;
}

describe("Svix signature", () => {
  it("accepts a valid signature among several and rejects a tampered body or an old timestamp", async () => {
    const id = "msg_1";
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const body = '{"type":"email.received"}';
    const signature = await computeSvixSignature(INBOUND_SECRET, id, timestamp, body);
    const headers = { id, timestamp, signature: `v1,invalid v1,${signature}` };

    expect(await verifySvixSignature(body, headers, INBOUND_SECRET, 300)).toBe(true);
    expect(await verifySvixSignature(`${body} `, headers, INBOUND_SECRET, 300)).toBe(false);
    expect(await verifySvixSignature(body, headers, STATUS_SECRET, 300)).toBe(false);
    expect(
      await verifySvixSignature(body, headers, INBOUND_SECRET, 300, Date.now() + 10 * 60 * 1000)
    ).toBe(false);
  });
});

describe("/api/email/inbound", () => {
  it("rejects a request signed with the delivery-status webhook secret", async () => {
    await seedEmailConfig();
    const requests = stubResendApi([]);
    const response = await postSigned("/api/email/inbound", receivedEvent("e1"), STATUS_SECRET);
    expect(response.status).toBe(401);
    expect(requests).toHaveLength(0);
  });

  it("refuses everything when its secret is not configured", async () => {
    delete process.env.RESEND_INBOUND_WEBHOOK_SECRET;
    const response = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(response.status).toBe(401);
  });

  it("creates a conversation from the body fetched from Resend, with its attachments", async () => {
    const workspaceId = await seedEmailConfig();
    stubResendApi([
      {
        id: "e1",
        attachments: [
          {
            id: "a1",
            filename: "invoice.pdf",
            content_type: "application/pdf",
            size: 12,
            download_url: "https://files.example.com/a1",
          },
        ],
      },
    ]);

    const response = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(response.status).toBe(200);

    const stored = await t.run(async (ctx) => {
      const conversations = await ctx.db.query("conversations").collect();
      const messages = await ctx.db.query("messages").collect();
      const visitors = await ctx.db.query("visitors").collect();
      return { conversations, messages, visitors };
    });
    expect(stored.conversations).toHaveLength(1);
    expect(stored.conversations[0]).toMatchObject({
      workspaceId,
      channel: "email",
      subject: "Need help",
    });
    expect(stored.visitors[0].email).toBe("customer@example.com");
    expect(stored.messages).toHaveLength(1);
    expect(stored.messages[0].content).toBe("Plain body");
    expect(stored.messages[0].emailMetadata?.messageId).toBe("<e1@example.com>");
    const attachment = stored.messages[0].emailMetadata?.attachments?.[0];
    expect(attachment).toMatchObject({ filename: "invoice.pdf", contentType: "application/pdf" });
    expect(attachment?.storageId).toBeDefined();
  });

  it("stores an HTML-only e-mail as readable text, without tags or entities", async () => {
    await seedEmailConfig();
    stubResendApi([
      {
        id: "e1",
        text: null,
        html: '<html><head><style>p{color:red}</style></head><body><div dir="auto">I can&#39;t log in<br>Thanks &amp; regards</div></body></html>',
      },
    ]);

    const response = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(response.status).toBe(200);

    const messages = await t.run(async (ctx) => await ctx.db.query("messages").collect());
    expect(messages[0].content).toBe("I can't log in\nThanks & regards");
  });

  it("adds a reply to the existing conversation through In-Reply-To", async () => {
    await seedEmailConfig();
    stubResendApi([
      { id: "e1" },
      {
        id: "e2",
        subject: "Something else entirely",
        headers: { "In-Reply-To": "<e1@example.com>", References: "<e1@example.com>" },
      },
    ]);

    await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    const response = await postSigned(
      "/api/email/inbound",
      receivedEvent("e2", { subject: "Something else entirely" }),
      INBOUND_SECRET
    );
    expect(response.status).toBe(200);

    const counts = await t.run(async (ctx) => ({
      conversations: (await ctx.db.query("conversations").collect()).length,
      messages: (await ctx.db.query("messages").collect()).length,
    }));
    expect(counts).toEqual({ conversations: 1, messages: 2 });
  });

  it("does not add the same e-mail twice when Resend retries", async () => {
    await seedEmailConfig();
    stubResendApi([{ id: "e1" }]);

    await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    const retry = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ duplicate: true });

    const messages = await t.run(async (ctx) => await ctx.db.query("messages").collect());
    expect(messages).toHaveLength(1);
  });

  it("acknowledges an unknown recipient or a disabled channel without fetching anything", async () => {
    stubResendApi([{ id: "e1" }]);
    const unknown = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toMatchObject({ ignored: "unknown_recipient" });

    await seedEmailConfig(false);
    const disabled = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(await disabled.json()).toMatchObject({ ignored: "email_channel_disabled" });

    const messages = await t.run(async (ctx) => await ctx.db.query("messages").collect());
    expect(messages).toHaveLength(0);
  });

  it("ignores other event types", async () => {
    const response = await postSigned(
      "/api/email/inbound",
      { type: "email.delivered", data: { email_id: "x" } },
      INBOUND_SECRET
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ignored: "unsupported_event" });
  });

  it("answers 502 when the Resend API fails, so that Resend retries", async () => {
    await seedEmailConfig();
    stubResendApi([{ id: "e1", status: 500 }]);
    const response = await postSigned("/api/email/inbound", receivedEvent("e1"), INBOUND_SECRET);
    expect(response.status).toBe(502);
  });
});

describe("/api/email/webhook", () => {
  it("accepts a delivery event signed with its own secret only", async () => {
    const event = { type: "email.delivered", data: { email_id: "unknown" } };
    const ok = await postSigned("/api/email/webhook", event, STATUS_SECRET);
    expect(ok.status).toBe(200);
    const wrong = await postSigned("/api/email/webhook", event, INBOUND_SECRET);
    expect(wrong.status).toBe(401);
  });
});
