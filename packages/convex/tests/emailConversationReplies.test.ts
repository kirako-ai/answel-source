import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockParse = vi.fn();

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: mockParse };
  },
}));

import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";
import {
  resolveEmailSending,
  sendConversationEmailReply,
  sendEmailReplyOrMarkFailed,
} from "../convex/lib/emailReply";
import { call, insertConversation, insertContact, seedWorkspace } from "./helpers/publicApi";

/**
 * Replies on e-mail conversations (#266): the inbox, the public API and the AI agent send them
 * as e-mails in the visitor's thread. Chat conversations and internal notes send nothing.
 */

const modules = import.meta.glob("../convex/**/*.ts");

const SES_ENV = {
  SES_REGION: "us-east-1",
  SES_ACCOUNT_ID: "123456789012",
  SES_ACCESS_KEY_ID: "AKIADUMMY",
  SES_SECRET_ACCESS_KEY: "dummy-secret",
  SES_CONFIGURATION_SET: "answel-test",
} as const;

let t: ReturnType<typeof convexTest>;
const savedEnv: Record<string, string | undefined> = {};

function setEnv(name: string, value: string | undefined) {
  if (!(name in savedEnv)) {
    savedEnv[name] = process.env[name];
  }
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  mockParse.mockReset();
  setEnv("STRIPE_SECRET_KEY", undefined);
  setEnv("RESEND_API_KEY", undefined);
  setEnv("ANTHROPIC_API_KEY", undefined);
  for (const [name, value] of Object.entries(SES_ENV)) {
    setEnv(name, value);
  }
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
    delete savedEnv[name];
  }
});

const INCOMING_ID = "<incoming-1@mail.customer.test>";
const EARLIER_ID = "<earlier-0@mail.customer.test>";

async function seed(options: { channel?: "chat" | "email"; fromEmail?: string } = {}) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const userId = await ctx.db.insert("users", {
      email: "alice@acme.test",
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
      sessionId: "email-customer@example.com",
      workspaceId,
      email: "customer@example.com",
      createdAt: now,
    });
    const channel = options.channel ?? "email";
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      channel,
      subject: "My invoice",
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      unreadByVisitor: 0,
      unreadByAgent: 1,
    });
    await ctx.db.insert("messages", {
      conversationId,
      workspaceId,
      senderId: visitorId,
      senderType: "visitor",
      content: "Hello, my invoice is wrong",
      ...(channel === "email"
        ? {
            channel: "email" as const,
            emailMetadata: {
              subject: "My invoice",
              from: "Customer <Customer@Example.com>",
              to: ["inbox@mail.answel.com"],
              messageId: INCOMING_ID,
              inReplyTo: EARLIER_ID,
              references: [EARLIER_ID],
            },
          }
        : {}),
      createdAt: now,
    });
    if (channel === "email") {
      await ctx.db.insert("emailThreads", {
        workspaceId,
        conversationId,
        messageId: INCOMING_ID,
        inReplyTo: EARLIER_ID,
        references: [EARLIER_ID],
        subject: "My invoice",
        normalizedSubject: "my invoice",
        senderEmail: "customer@example.com",
        createdAt: now,
      });
    }
    const forwardingAddress = `inbox-${workspaceId.toString().slice(-8)}@mail.answel.com`;
    await ctx.db.insert("emailConfigs", {
      workspaceId,
      forwardingAddress,
      fromName: "Acme support",
      fromEmail: options.fromEmail,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, userId, sessionId, visitorId, conversationId, forwardingAddress };
  });
}

type Seed = Awaited<ReturnType<typeof seed>>;

function asMember(s: Seed) {
  return t.withIdentity({ subject: `${s.userId}|${s.sessionId}` });
}

async function memberReplies(s: Seed, content: string) {
  return await asMember(s).mutation(api.messages.send, {
    conversationId: s.conversationId,
    senderId: s.userId,
    senderType: "agent",
    content,
  });
}

async function scheduledJobs() {
  const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return jobs.map((job) => ({ name: job.name, args: job.args[0] as Record<string, unknown> }));
}

type EmailJob = {
  messageId: Id<"messages">;
  to: string[];
  subject: string;
  htmlBody: string;
  textBody?: string;
  fromName: string;
  fromEmail: string;
  provider: string;
  replyTo?: string;
  emailMessageId: string;
  inReplyTo?: string;
  references?: string[];
};

async function emailJobs(): Promise<EmailJob[]> {
  return (await scheduledJobs())
    .filter((job) => job.name.includes("sendEmailViaProvider"))
    .map((job) => job.args as unknown as EmailJob);
}

async function notificationJobs() {
  return (await scheduledJobs()).filter((job) => job.name.includes("notifyNewMessage"));
}

describe("reply on an e-mail conversation", () => {
  it("leaves as an e-mail in the thread, from the answel address", async () => {
    const s = await seed();
    const messageId = await memberReplies(s, "We are fixing it.\n\nSorry for the trouble.");

    const jobs = await emailJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      messageId,
      to: ["customer@example.com"],
      subject: "Re: My invoice",
      fromName: "Acme support",
      fromEmail: s.forwardingAddress,
      provider: "resend",
      inReplyTo: INCOMING_ID,
      references: [EARLIER_ID, INCOMING_ID],
      textBody: "We are fixing it.\n\nSorry for the trouble.",
      htmlBody: "<p>We are fixing it.</p><p>Sorry for the trouble.</p>",
    });
    expect(jobs[0].emailMessageId).toMatch(/^<.+@mail\.answel\.com>$/);

    // The message carries what was sent, and its thread is known for the visitor's answer
    const message = await t.run((ctx) => ctx.db.get(messageId));
    expect(message).toMatchObject({
      channel: "email",
      deliveryStatus: "pending",
      content: "We are fixing it.\n\nSorry for the trouble.",
      emailMetadata: {
        subject: "Re: My invoice",
        from: s.forwardingAddress,
        to: ["customer@example.com"],
        messageId: jobs[0].emailMessageId,
        inReplyTo: INCOMING_ID,
      },
    });
    const thread = await t.run((ctx) =>
      ctx.db
        .query("emailThreads")
        .withIndex("by_message_id", (q) => q.eq("messageId", jobs[0].emailMessageId))
        .first()
    );
    expect(thread?.conversationId).toBe(s.conversationId);
  });

  it("is not notified a second time", async () => {
    const s = await seed();
    await memberReplies(s, "We are fixing it.");
    expect(await emailJobs()).toHaveLength(1);
    expect(await notificationJobs()).toHaveLength(0);
  });

  it("escapes the reply in the HTML body", async () => {
    const s = await seed();
    await memberReplies(s, "Use <b>this</b> & that");
    expect((await emailJobs())[0].htmlBody).toBe("<p>Use &lt;b&gt;this&lt;/b&gt; &amp; that</p>");
  });

  it("answers with the subject as is when it already starts with Re:", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      const messages = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .collect();
      await ctx.db.patch(messages[0]._id, {
        emailMetadata: { ...messages[0].emailMetadata, subject: "RE: My invoice" },
      });
      const thread = await ctx.db
        .query("emailThreads")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .first();
      await ctx.db.patch(thread!._id, { subject: "RE: My invoice" });
    });
    await memberReplies(s, "Hi");
    expect((await emailJobs())[0].subject).toBe("RE: My invoice");
  });

  it("threads under the visitor's last e-mail on a second reply", async () => {
    const s = await seed();
    await memberReplies(s, "First");
    await memberReplies(s, "Second");
    const jobs = await emailJobs();
    expect(jobs).toHaveLength(2);
    expect(jobs[1].inReplyTo).toBe(INCOMING_ID);
    expect(jobs[1].emailMessageId).not.toBe(jobs[0].emailMessageId);
  });

  it("sends from an address on a verified domain through SES, with a Reply-To to the inbox", async () => {
    const s = await seed({ fromEmail: "support@acme.test" });
    await t.run(async (ctx) => {
      await ctx.db.insert("emailSendingDomains", {
        workspaceId: s.workspaceId,
        domain: "acme.test",
        status: "verified",
        records: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    await memberReplies(s, "Hi");
    expect((await emailJobs())[0]).toMatchObject({
      fromEmail: "support@acme.test",
      provider: "ses",
      replyTo: s.forwardingAddress,
    });
  });

  it("refuses the reply, and stores nothing, when the address is no longer allowed", async () => {
    const s = await seed({ fromEmail: "support@removed.test" });
    await expect(memberReplies(s, "Hi")).rejects.toThrow(/verified domain/);
    expect(await emailJobs()).toHaveLength(0);
    const messages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .collect()
    );
    expect(messages).toHaveLength(1);
  });

  it("refuses the reply when the e-mail channel is off", async () => {
    const s = await seed();
    await t.run(async (ctx) => {
      const config = await ctx.db
        .query("emailConfigs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceId))
        .first();
      await ctx.db.patch(config!._id, { enabled: false });
    });
    await expect(memberReplies(s, "Hi")).rejects.toThrow(/not configured/);
    expect(await emailJobs()).toHaveLength(0);
  });

  it("adds attachments as links", async () => {
    const s = await seed();
    const attachmentId = await t.run(async (ctx) => {
      const storageId = await ctx.storage.store(new Blob(["pdf"]));
      return await ctx.db.insert("supportAttachments", {
        workspaceId: s.workspaceId,
        storageId,
        fileName: "invoice.pdf",
        mimeType: "application/pdf",
        size: 3,
        status: "attached",
        uploadedByType: "agent",
        uploadedById: s.userId,
        createdAt: Date.now(),
      });
    });
    await t.run(async (ctx) => {
      // The reply carries the attachment as the inbox composer binds it
      const messageId = await ctx.db.insert("messages", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        senderId: s.userId,
        senderType: "agent",
        content: "Here it is",
        attachmentIds: [attachmentId],
        createdAt: Date.now(),
      });
      const message = (await ctx.db.get(messageId))!;
      const conversation = (await ctx.db.get(s.conversationId))!;
      await sendConversationEmailReply(ctx, {
        conversation,
        message,
        text: "Here it is",
        sending: await resolveEmailSending(ctx, s.workspaceId),
      });
    });
    const job = (await emailJobs())[0];
    expect(job.textBody).toContain("invoice.pdf: https://");
    expect(job.htmlBody).toContain('<a href="https://');
  });
});

describe("what does not leave as an e-mail", () => {
  it("a reply on a chat conversation", async () => {
    const s = await seed({ channel: "chat" });
    await memberReplies(s, "We are fixing it.");
    expect(await emailJobs()).toHaveLength(0);
    // Notified as before
    expect(await notificationJobs()).toHaveLength(1);
  });

  it("an internal note", async () => {
    const s = await seed();
    await asMember(s).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: "Customer is on the legacy plan",
    });
    expect(await emailJobs()).toHaveLength(0);
    expect(await notificationJobs()).toHaveLength(0);
  });

  it("the visitor's own e-mail", async () => {
    const s = await seed();
    await t.mutation(internal.emailChannel.processInboundEmail, {
      workspaceId: s.workspaceId,
      from: "customer@example.com",
      to: [s.forwardingAddress],
      subject: "Re: My invoice",
      textBody: "Thanks",
      messageId: "<incoming-2@mail.customer.test>",
      inReplyTo: INCOMING_ID,
    });
    expect(await emailJobs()).toHaveLength(0);
  });
});

describe("reply by the public API", () => {
  it("leaves as an e-mail in the thread of an e-mail conversation", async () => {
    const acme = await seedWorkspace(t);
    const contact = await insertContact(t, acme.workspaceId, { email: "ada@example.com" });
    const conversationId = await insertConversation(t, acme.workspaceId, contact, {
      channel: "email",
    });
    await t.run(async (ctx) => {
      const first = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .first();
      await ctx.db.patch(first!._id, {
        channel: "email",
        emailMetadata: { subject: "Question", from: "ada@example.com", messageId: INCOMING_ID },
      });
      await ctx.db.insert("emailThreads", {
        workspaceId: acme.workspaceId,
        conversationId,
        messageId: INCOMING_ID,
        subject: "Question",
        normalizedSubject: "question",
        senderEmail: "ada@example.com",
        createdAt: Date.now(),
      });
      await ctx.db.insert("emailConfigs", {
        workspaceId: acme.workspaceId,
        forwardingAddress: `inbox-${acme.workspaceId.toString().slice(-8)}@mail.answel.com`,
        enabled: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    const reply = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "Answer by API" },
    });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({ channel: "email", body: "Answer by API" });
    const jobs = await emailJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      to: ["ada@example.com"],
      subject: "Re: Question",
      inReplyTo: INCOMING_ID,
    });
    expect(await notificationJobs()).toHaveLength(0);
  });

  it("answers 409 when the e-mail channel is off, and stores nothing", async () => {
    const acme = await seedWorkspace(t);
    const contact = await insertContact(t, acme.workspaceId, { email: "ada@example.com" });
    const conversationId = await insertConversation(t, acme.workspaceId, contact, {
      channel: "email",
    });
    const reply = await call(t, acme.writeKey, "POST", `/v1/conversations/${conversationId}/messages`, {
      body: { body: "Answer by API" },
    });
    expect(reply.status).toBe(409);
    expect(await emailJobs()).toHaveLength(0);
  });
});

describe("reply of the AI agent", () => {
  it("leaves as an e-mail too, from the workspace address", async () => {
    const s = await seed();
    const messageId = await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId: s.conversationId,
      content: "Here is how to download your invoice.",
      senderId: "ai-agent",
      sendByEmail: true,
    });
    const jobs = await emailJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      messageId,
      to: ["customer@example.com"],
      subject: "Re: My invoice",
      fromEmail: s.forwardingAddress,
      inReplyTo: INCOMING_ID,
      textBody: "Here is how to download your invoice.",
    });
    expect(await notificationJobs()).toHaveLength(0);
  });

  it("renders its Markdown as HTML, without images or raw HTML", async () => {
    const s = await seed();
    await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId: s.conversationId,
      content:
        "**Steps**\n\n- Open [billing](https://acme.test/billing)\n- Click <b>Download</b>\n\n![x](https://evil.test/p.png)",
      senderId: "ai-agent",
      sendByEmail: true,
    });
    const html = (await emailJobs())[0].htmlBody;
    expect(html).toContain("<strong>Steps</strong>");
    expect(html).toContain("<li>Open <a href=\"https://acme.test/billing\">billing</a></li>");
    expect(html).toContain("&lt;b&gt;Download&lt;/b&gt;");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
  });

  it("does not send its fallback message by e-mail (generation failed)", async () => {
    const s = await seed();
    const messageId = await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId: s.conversationId,
      content: "I'm having trouble processing your request right now.",
      senderId: "ai-agent",
    });
    expect(await emailJobs()).toHaveLength(0);
    expect(await notificationJobs()).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.get(messageId)))?.deliveryStatus).toBeUndefined();
  });

  it("still notifies on a chat conversation", async () => {
    const s = await seed({ channel: "chat" });
    await t.mutation(internal.messages.internalSendBotMessage, {
      conversationId: s.conversationId,
      content: "Hi",
      senderId: "ai-agent",
    });
    expect(await emailJobs()).toHaveLength(0);
    expect(await notificationJobs()).toHaveLength(1);
  });
});

describe("translation", () => {
  const REPLY = "We are refunding you today.";
  const REPLY_DE = "Wir erstatten Ihnen den Betrag heute.";

  function parsed(output: Record<string, string>) {
    return {
      stop_reason: "end_turn",
      parsed_output: output,
      usage: { input_tokens: 120, output_tokens: 30 },
    };
  }

  async function settle() {
    for (let step = 0; step < 5; step += 1) {
      vi.advanceTimersByTime(1_000);
      await t.finishInProgressScheduledFunctions();
    }
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  }

  function resendRequests() {
    const sent: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });
    setEnv("RESEND_API_KEY", "re_dummy");
    return sent;
  }

  it("sends the reply in the visitor's language, never the team's original", async () => {
    setEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    mockParse.mockImplementation(async (request: { messages: { content: string }[] }) =>
      parsed({
        language: "en",
        translation: request.messages[0].content === REPLY ? REPLY_DE : "x",
      })
    );
    const s = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(s.conversationId, { visitorLanguage: "de" });
    });
    const sent = resendRequests();

    const messageId = await memberReplies(s, REPLY);

    // Held until translated: nothing leaves yet
    expect(await emailJobs()).toHaveLength(0);
    expect((await t.run((ctx) => ctx.db.get(messageId)))?.translationStatus).toBe("pending");

    await settle();

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: ["customer@example.com"],
      subject: "Re: My invoice",
      text: REPLY_DE,
      headers: {
        "In-Reply-To": INCOMING_ID,
        References: `${EARLIER_ID} ${INCOMING_ID}`,
      },
    });
    expect(String(sent[0].html)).toContain(REPLY_DE);
    expect(JSON.stringify(sent[0])).not.toContain(REPLY);

    // The team keeps its own words; the e-mail is recorded as sent, and the visitor is not
    // notified a second time
    const message = await t.run((ctx) => ctx.db.get(messageId));
    expect(message).toMatchObject({
      content: REPLY,
      deliveryStatus: "sent",
      translation: { text: REPLY_DE, sourceLanguage: "en", targetLanguage: "de" },
    });
    // The send ran (its job is kept as done), and no notification was scheduled next to it
    expect(await emailJobs()).toHaveLength(1);
    expect(await notificationJobs()).toHaveLength(0);
  });

  it("sends the original when the translation fails", async () => {
    setEnv("ANTHROPIC_API_KEY", "test-anthropic-key");
    mockParse.mockRejectedValue(new Error("overloaded"));
    const s = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(s.conversationId, { visitorLanguage: "de" });
    });
    const sent = resendRequests();

    const messageId = await memberReplies(s, REPLY);
    await settle();

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ text: REPLY });
    expect((await t.run((ctx) => ctx.db.get(messageId)))?.translationStatus).toBe("failed");
  });
});

describe("recipient and thread", () => {
  it("goes to the contact, not to a person in copy who answered all", async () => {
    const s = await seed();
    // Someone in copy of the customer's e-mail answers all: the e-mail enters the conversation
    const inbound = await t.mutation(internal.emailChannel.processInboundEmail, {
      workspaceId: s.workspaceId,
      from: "Colleague <colleague@example.com>",
      to: [s.forwardingAddress, "customer@example.com"],
      subject: "Re: My invoice",
      textBody: "Adding my two cents",
      messageId: "<reply-all@mail.colleague.test>",
      inReplyTo: INCOMING_ID,
      references: [EARLIER_ID, INCOMING_ID],
    });
    expect(inbound.conversationId).toBe(s.conversationId);

    await memberReplies(s, "Thanks, we are on it.");
    expect((await emailJobs())[0]).toMatchObject({
      to: ["customer@example.com"],
      inReplyTo: INCOMING_ID,
    });
  });

  it("refuses the reply, and stores nothing, when the contact never wrote by e-mail", async () => {
    const s = await seed();
    // Only an address typed in the widget is known: it must not receive the reply
    await t.run(async (ctx) => {
      const threads = await ctx.db
        .query("emailThreads")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .collect();
      for (const thread of threads) {
        await ctx.db.delete(thread._id);
      }
    });
    await expect(memberReplies(s, "Hi")).rejects.toThrow(/has not written by e-mail/);
    expect(await emailJobs()).toHaveLength(0);
    const messages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .collect()
    );
    expect(messages).toHaveLength(1);
  });

  it("keeps only well-formed identifiers in the headers, the last 20", async () => {
    const s = await seed();
    const chain = Array.from({ length: 25 }, (_, i) => `<ref-${i}@mail.customer.test>`);
    await t.run(async (ctx) => {
      const thread = await ctx.db
        .query("emailThreads")
        .withIndex("by_conversation", (q) => q.eq("conversationId", s.conversationId))
        .first();
      await ctx.db.patch(thread!._id, {
        references: [...chain, "<x@y>\r\nBcc: victim@example.com", "no-brackets@mail.test"],
      });
    });
    await memberReplies(s, "Hi");
    const job = (await emailJobs())[0];
    expect(job.inReplyTo).toBe(INCOMING_ID);
    expect(job.references).toEqual([...chain.slice(-19), INCOMING_ID]);
  });
});

describe("inbound e-mail across workspaces", () => {
  it("does not join a conversation of another workspace through its Message-ID", async () => {
    const victim = await seed();
    await memberReplies(victim, "Your refund is on its way.");
    const knownId = (await emailJobs())[0].emailMessageId;
    const other = await seed();

    // Sent to another workspace's address, with an identifier of the first workspace's thread
    const inbound = await t.mutation(internal.emailChannel.processInboundEmail, {
      workspaceId: other.workspaceId,
      from: "intruder@example.com",
      to: [other.forwardingAddress],
      subject: "Re: My invoice",
      textBody: "Hello",
      messageId: "<intruder-1@mail.intruder.test>",
      inReplyTo: knownId,
      references: [knownId],
    });
    expect(inbound.conversationId).not.toBe(victim.conversationId);
    const victimMessages = await t.run((ctx) =>
      ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", victim.conversationId))
        .collect()
    );
    expect(victimMessages).toHaveLength(2);

    const found = await t.query(internal.emailChannel.findConversationByThread, {
      workspaceId: other.workspaceId,
      inReplyTo: knownId,
      references: [knownId],
      subject: "Something else",
      senderEmail: "nobody@example.com",
    });
    expect(found).toBeNull();
  });
});

describe("read-only workspace", () => {
  it("marks a held reply failed instead of dropping it", async () => {
    const s = await seed();
    setEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
    const messageId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("messages", {
        conversationId: s.conversationId,
        workspaceId: s.workspaceId,
        senderId: s.userId,
        senderType: "agent",
        content: "Held for translation",
        createdAt: Date.now(),
      });
      const subscription = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceId))
        .first();
      await ctx.db.patch(subscription!._id, { trialEndsAt: Date.now() - 1 });
      await sendEmailReplyOrMarkFailed(
        ctx,
        (await ctx.db.get(s.conversationId))!,
        (await ctx.db.get(id))!,
        "Held for translation"
      );
      return id;
    });
    expect(await emailJobs()).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.get(messageId))).toMatchObject({
      channel: "email",
      deliveryStatus: "failed",
    });
  });
});
