import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFunctionReference } from "convex/server";
import { internal } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import { call, newTestConvex, seedWorkspace, type TestConvex } from "./helpers/publicApi";

// #269: an inbound e-mail only reaches a visitor whose address is trusted (set by the inbound
// e-mail channel or the API), and a visitor's session id alone does not give access to it.

type BootResult = { visitor: Doc<"visitors">; sessionToken: string; expiresAt: number };
const BOOT = makeFunctionReference<
  "mutation",
  {
    workspaceId: Id<"workspaces">;
    sessionId: string;
    email?: string;
    externalUserId?: string;
    userHash?: string;
  },
  BootResult
>("widgetSessions:boot");

const LIST_CONVERSATIONS = makeFunctionReference<
  "query",
  { workspaceId?: Id<"workspaces">; sessionToken?: string },
  Array<{ _id: Id<"conversations"> }>
>("conversations:listByVisitor");

const GET_BY_SESSION = makeFunctionReference<
  "query",
  { sessionId: string; sessionToken?: string },
  Doc<"visitors"> | null
>("visitors:getBySession");

const ADDRESS = "ada@example.test";
const SECRET = "test-identity-secret";

let t: TestConvex;

beforeEach(() => {
  vi.useFakeTimers();
  t = newTestConvex();
});

afterEach(async () => {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

async function inbound(
  workspaceId: Id<"workspaces">,
  messageId: string,
  extra: { subject?: string; inReplyTo?: string } = {}
) {
  const result = await t.mutation(internal.emailChannel.processInboundEmail, {
    workspaceId,
    from: `Ada <${ADDRESS}>`,
    to: ["support@inbound.test"],
    subject: extra.subject ?? "Question",
    textBody: "Hello",
    messageId,
    inReplyTo: extra.inReplyTo,
  });
  const conversation = await t.run(async (ctx) => ctx.db.get(result.conversationId));
  return { conversationId: result.conversationId, visitorId: conversation!.visitorId! };
}

async function visitorsWithAddress(workspaceId: Id<"workspaces">) {
  return await t.run(async (ctx) =>
    ctx.db
      .query("visitors")
      .withIndex("by_email", (q) => q.eq("workspaceId", workspaceId).eq("email", ADDRESS))
      .collect()
  );
}

describe("inbound e-mail is attached only to a trusted address", () => {
  it("does not reach an anonymous visitor who typed the address in the widget", async () => {
    const { workspaceId } = await seedWorkspace(t);
    const anonymous = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "widget-session-anonymous",
      email: ADDRESS,
    });

    const received = await inbound(workspaceId, "<first@mail.example.test>");

    expect(received.visitorId).not.toBe(anonymous.visitor._id);
    expect(await visitorsWithAddress(workspaceId)).toHaveLength(2);
    const listed = await t.query(LIST_CONVERSATIONS, {
      workspaceId,
      sessionToken: anonymous.sessionToken,
    });
    expect(listed.map((c) => c._id)).not.toContain(received.conversationId);
  });

  it("does not reach a verified identity whose address came from the browser", async () => {
    const { workspaceId } = await seedWorkspace(t);
    await t.run(async (ctx) =>
      ctx.db.patch(workspaceId, {
        identityVerificationEnabled: true,
        identityVerificationMode: "optional",
        identitySecret: SECRET,
      })
    );
    const verified = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "widget-session-verified",
      email: ADDRESS,
      externalUserId: "user-1",
      userHash: createHmac("sha256", SECRET).update("user-1").digest("hex"),
    });
    expect(verified.visitor.identityVerified).toBe(true);

    const received = await inbound(workspaceId, "<first@mail.example.test>");
    expect(received.visitorId).not.toBe(verified.visitor._id);
  });

  it("reaches a contact created by the API, also once verified in the widget", async () => {
    const acme = await seedWorkspace(t);
    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: ADDRESS, externalUserId: "user-1" },
    });
    expect(created.status).toBe(201);
    const contactId = created.body.id as Id<"visitors">;

    expect((await inbound(acme.workspaceId, "<first@mail.example.test>")).visitorId).toBe(
      contactId
    );

    await t.run(async (ctx) =>
      ctx.db.patch(acme.workspaceId, {
        identityVerificationEnabled: true,
        identityVerificationMode: "optional",
        identitySecret: SECRET,
      })
    );
    const booted = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-session-contact",
      email: ADDRESS,
      externalUserId: "user-1",
      userHash: createHmac("sha256", SECRET).update("user-1").digest("hex"),
    });
    expect(booted.visitor._id).toBe(contactId);
    expect((await inbound(acme.workspaceId, "<second@mail.example.test>")).visitorId).toBe(
      contactId
    );
  });

  it("does not trust a contact typed in the widget: the API creates its own (#276)", async () => {
    const acme = await seedWorkspace(t);
    const anonymous = await t.mutation(BOOT, {
      workspaceId: acme.workspaceId,
      sessionId: "widget-session-anonymous",
      email: ADDRESS,
    });
    const upserted = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: ADDRESS, name: "Ada" },
    });
    expect(upserted.status).toBe(201);
    expect(upserted.body.id).not.toBe(anonymous.visitor._id);

    // The e-mail goes to the contact the API created, never to the anonymous one
    const received = await inbound(acme.workspaceId, "<first@mail.example.test>");
    expect(received.visitorId).toBe(upserted.body.id);
  });

  it("keeps the e-mail contact for the following e-mails, including one created before #269", async () => {
    const { workspaceId } = await seedWorkspace(t);
    const first = await inbound(workspaceId, "<first@mail.example.test>");
    const second = await inbound(workspaceId, "<second@mail.example.test>", {
      subject: "Re: Question",
      inReplyTo: "<first@mail.example.test>",
    });
    expect(second.visitorId).toBe(first.visitorId);
    expect(second.conversationId).toBe(first.conversationId);

    // A contact of the inbound channel created before #269: no provenance, old session id
    const other = await seedWorkspace(t, "Other");
    const legacyId = await t.run(async (ctx) =>
      ctx.db.insert("visitors", {
        sessionId: `email-${ADDRESS}-1765600000000`,
        workspaceId: other.workspaceId,
        email: ADDRESS,
        createdAt: Date.now(),
      })
    );
    expect((await inbound(other.workspaceId, "<legacy@mail.example.test>")).visitorId).toBe(
      legacyId
    );
  });

  it("does not add an e-mail to a conversation of an anonymous visitor created before #269", async () => {
    const { workspaceId } = await seedWorkspace(t);
    const anonymous = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "widget-session-anonymous",
      email: ADDRESS,
    });
    // Before #269, the first e-mail of this address went to the anonymous visitor
    const oldConversation = await t.run(async (ctx) => {
      const now = Date.now();
      const conversationId = await ctx.db.insert("conversations", {
        workspaceId,
        visitorId: anonymous.visitor._id,
        status: "open",
        channel: "email",
        subject: "Question",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("emailThreads", {
        workspaceId,
        conversationId,
        messageId: "<old@mail.example.test>",
        subject: "Question",
        normalizedSubject: "question",
        senderEmail: ADDRESS,
        createdAt: now,
      });
      return conversationId;
    });

    const received = await inbound(workspaceId, "<reply@mail.example.test>", {
      subject: "Re: Question",
      inReplyTo: "<old@mail.example.test>",
    });
    expect(received.conversationId).not.toBe(oldConversation);
    expect(received.visitorId).not.toBe(anonymous.visitor._id);
  });
});

describe("session ids of visitors created by the server", () => {
  it("cannot be rebuilt from the address or the workspace", async () => {
    const acme = await seedWorkspace(t);
    const fromEmail = await inbound(acme.workspaceId, "<first@mail.example.test>");
    const created = await call(t, acme.writeKey, "POST", "/v1/contacts", {
      body: { email: "grace@example.test", externalUserId: "user-2" },
    });

    const [emailVisitor, apiVisitor] = await t.run(async (ctx) =>
      Promise.all([
        ctx.db.get(fromEmail.visitorId),
        ctx.db.get(created.body.id as Id<"visitors">),
      ])
    );
    expect(emailVisitor!.sessionId).toMatch(/^email-[0-9a-f]{32}$/);
    expect(apiVisitor!.sessionId).toMatch(/^api-[0-9a-f]{32}$/);
    expect(apiVisitor!.sessionId).not.toContain(acme.workspaceId);
  });
});

describe("visitors.getBySession", () => {
  it("needs the widget session token of this visitor", async () => {
    const { workspaceId } = await seedWorkspace(t);
    const own = await t.mutation(BOOT, { workspaceId, sessionId: "widget-session-own" });
    const other = await t.mutation(BOOT, { workspaceId, sessionId: "widget-session-other" });

    expect(await t.query(GET_BY_SESSION, { sessionId: "widget-session-own" })).toBeNull();
    expect(
      await t.query(GET_BY_SESSION, {
        sessionId: "widget-session-own",
        sessionToken: other.sessionToken,
      })
    ).toBeNull();
    expect(
      (
        await t.query(GET_BY_SESSION, {
          sessionId: "widget-session-own",
          sessionToken: own.sessionToken,
        })
      )?._id
    ).toBe(own.visitor._id);
  });

  it("does not return a visitor created by the inbound e-mail channel", async () => {
    const { workspaceId } = await seedWorkspace(t);
    const received = await inbound(workspaceId, "<first@mail.example.test>");
    const visitor = await t.run(async (ctx) => ctx.db.get(received.visitorId));
    expect(await t.query(GET_BY_SESSION, { sessionId: visitor!.sessionId })).toBeNull();
  });
});
