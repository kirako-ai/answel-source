import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import type { Doc, Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

// #264: a widget session is attached to an existing contact only through a verified identity
// (HMAC of the user id). Typing a contact's e-mail never gives access to its conversations.

const modules = import.meta.glob("../convex/**/*.ts");

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;

type BootArgs = {
  workspaceId: Id<"workspaces">;
  sessionId: string;
  email?: string;
  name?: string;
  externalUserId?: string;
  userHash?: string;
  existingVisitorId?: Id<"visitors">;
};
type BootResult = { visitor: Doc<"visitors">; sessionToken: string; expiresAt: number };

const BOOT = makeFunctionReference<"mutation", BootArgs, BootResult>("widgetSessions:boot");

const IDENTIFY = makeFunctionReference<
  "mutation",
  {
    visitorId?: Id<"visitors">;
    sessionToken?: string;
    email?: string;
    name?: string;
    externalUserId?: string;
    userHash?: string;
  },
  Doc<"visitors"> | null
>("visitors:identify");

const LIST_CONVERSATIONS = makeFunctionReference<
  "query",
  { workspaceId?: Id<"workspaces">; sessionToken?: string },
  Array<{ _id: Id<"conversations"> }>
>("conversations:listByVisitor");

const SECRET = "test-identity-secret";
const CONTACT_EMAIL = "contact@customer.example";
const CONTACT_USER_ID = "user-42";

function userHash(userId: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(userId).digest("hex");
}

beforeEach(() => {
  vi.useFakeTimers();
  t = convexTest(schema, modules);
});

afterEach(async () => {
  // identify schedules the series triggers: let them run inside the test
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
});

async function seedWorkspace(options: { identityVerification?: "optional" | "required" } = {}) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("workspaces", {
      name: "Acme",
      createdAt: Date.now(),
      ...(options.identityVerification && {
        identityVerificationEnabled: true,
        identityVerificationMode: options.identityVerification,
        identitySecret: SECRET,
      }),
    });
  });
}

/** An existing contact (created by the widget elsewhere, the API or an import) and its conversation. */
async function seedContact(
  workspaceId: Id<"workspaces">,
  contact: Partial<Doc<"visitors">> = {}
): Promise<{ contactId: Id<"visitors">; conversationId: Id<"conversations"> }> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const contactId = await ctx.db.insert("visitors", {
      sessionId: "session_contact_browser",
      workspaceId,
      email: CONTACT_EMAIL,
      name: "Real Contact",
      createdAt: now - 60_000,
      ...contact,
    });
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId: contactId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    });
    return { contactId, conversationId };
  });
}

async function listConversationIds(workspaceId: Id<"workspaces">, sessionToken: string) {
  const conversations = await t.query(LIST_CONVERSATIONS, { workspaceId, sessionToken });
  return conversations.map((conversation) => conversation._id);
}

async function getVisitor(visitorId: Id<"visitors">) {
  return await t.run(async (ctx) => await ctx.db.get(visitorId));
}

async function addConversation(workspaceId: Id<"workspaces">, visitorId: Id<"visitors">) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      createdAt: now,
      updatedAt: now,
    });
  });
}

describe("anonymous visitor typing a contact's e-mail (#264)", () => {
  it("boot with the e-mail creates a separate visitor that reads none of the contact's conversations", async () => {
    const workspaceId = await seedWorkspace();
    const { contactId, conversationId } = await seedContact(workspaceId);

    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_attacker",
      email: CONTACT_EMAIL,
    });

    expect(boot.visitor._id).not.toBe(contactId);
    expect(boot.visitor.email).toBe(CONTACT_EMAIL);
    expect(await listConversationIds(workspaceId, boot.sessionToken)).not.toContain(
      conversationId
    );

    const contact = await getVisitor(contactId);
    expect(contact?.sessionId).toBe("session_contact_browser");
  });

  it("email capture (identify) keeps the e-mail on the visitor, without merge", async () => {
    const workspaceId = await seedWorkspace();
    const { contactId, conversationId } = await seedContact(workspaceId);

    const boot = await t.mutation(BOOT, { workspaceId, sessionId: "session_attacker" });
    const ownConversationId = await addConversation(workspaceId, boot.visitor._id);

    const identified = await t.mutation(IDENTIFY, {
      visitorId: boot.visitor._id,
      sessionToken: boot.sessionToken,
      email: CONTACT_EMAIL,
    });

    expect(identified?._id).toBe(boot.visitor._id);
    expect(identified?.email).toBe(CONTACT_EMAIL);

    const visible = await listConversationIds(workspaceId, boot.sessionToken);
    expect(visible).toEqual([ownConversationId]);
    expect(visible).not.toContain(conversationId);

    // Nothing is lost for the team: both profiles and their conversations stay as they were
    expect(await getVisitor(contactId)).not.toBeNull();
    const conversations = await t.run(async (ctx) => ({
      contact: await ctx.db.get(conversationId),
      own: await ctx.db.get(ownConversationId),
    }));
    expect(conversations.contact?.visitorId).toBe(contactId);
    expect(conversations.own?.visitorId).toBe(boot.visitor._id);
  });

  it("an unverified user id is not a way into the contact either", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    const { contactId, conversationId } = await seedContact(workspaceId, {
      externalUserId: CONTACT_USER_ID,
      identityVerified: true,
    });

    const noHash = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_attacker_1",
      email: CONTACT_EMAIL,
      externalUserId: CONTACT_USER_ID,
    });
    expect(noHash.visitor._id).not.toBe(contactId);
    expect(await listConversationIds(workspaceId, noHash.sessionToken)).not.toContain(
      conversationId
    );

    const wrongHash = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_attacker_2",
      externalUserId: CONTACT_USER_ID,
      userHash: userHash(CONTACT_USER_ID, "not-the-secret"),
    });
    expect(wrongHash.visitor._id).not.toBe(contactId);
    expect(wrongHash.visitor.identityVerified).toBe(false);

    const identified = await t.mutation(IDENTIFY, {
      sessionToken: noHash.sessionToken,
      email: CONTACT_EMAIL,
      externalUserId: CONTACT_USER_ID,
    });
    expect(identified?._id).toBe(noHash.visitor._id);
    expect(await listConversationIds(workspaceId, noHash.sessionToken)).not.toContain(
      conversationId
    );
  });

  it("identify requires the visitor's session token", async () => {
    const workspaceId = await seedWorkspace();
    const { contactId } = await seedContact(workspaceId);

    await expect(
      t.mutation(IDENTIFY, { visitorId: contactId, email: "attacker@evil.example" })
    ).rejects.toThrow(/Session token required/);
    expect((await getVisitor(contactId))?.email).toBe(CONTACT_EMAIL);
  });

  it("identify works on the session's visitor, not on the visitorId sent by the client", async () => {
    const workspaceId = await seedWorkspace();
    const { contactId } = await seedContact(workspaceId);
    const boot = await t.mutation(BOOT, { workspaceId, sessionId: "session_attacker" });

    const identified = await t.mutation(IDENTIFY, {
      visitorId: contactId,
      sessionToken: boot.sessionToken,
      name: "Renamed",
    });

    expect(identified?._id).toBe(boot.visitor._id);
    expect((await getVisitor(contactId))?.name).toBe("Real Contact");
  });

  it("a session id of a visitor created by the server cannot be resumed", async () => {
    const workspaceId = await seedWorkspace();
    await seedContact(workspaceId, { sessionId: `email-${CONTACT_EMAIL}-1765600000000` });

    await expect(
      t.mutation(BOOT, { workspaceId, sessionId: `email-${CONTACT_EMAIL}-1765600000000` })
    ).rejects.toThrow(/Invalid session id/);
  });
});

describe("existingVisitorId sent by the client (#264)", () => {
  it("is refused when it is another visitor", async () => {
    const workspaceId = await seedWorkspace();
    const { contactId } = await seedContact(workspaceId);

    await expect(
      t.mutation(BOOT, {
        workspaceId,
        sessionId: "session_attacker",
        existingVisitorId: contactId,
      })
    ).rejects.toThrow(/does not belong to this session/);
  });

  it("is accepted when it is this browser's visitor", async () => {
    const workspaceId = await seedWorkspace();
    const first = await t.mutation(BOOT, { workspaceId, sessionId: "session_mine" });

    const again = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_mine",
      existingVisitorId: first.visitor._id,
    });
    expect(again.visitor._id).toBe(first.visitor._id);
  });

  it("is accepted for the contact of a verified identity", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    const { contactId } = await seedContact(workspaceId, {
      externalUserId: CONTACT_USER_ID,
      identityVerified: true,
    });

    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_new_device",
      externalUserId: CONTACT_USER_ID,
      userHash: userHash(CONTACT_USER_ID),
      existingVisitorId: contactId,
    });
    expect(boot.visitor._id).toBe(contactId);
  });
});

describe("verified identity (#264)", () => {
  it("boot attaches the session to the verified contact", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    const { contactId, conversationId } = await seedContact(workspaceId, {
      externalUserId: CONTACT_USER_ID,
      identityVerified: true,
    });

    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_new_device",
      email: CONTACT_EMAIL,
      externalUserId: CONTACT_USER_ID,
      userHash: userHash(CONTACT_USER_ID),
    });

    expect(boot.visitor._id).toBe(contactId);
    expect(await listConversationIds(workspaceId, boot.sessionToken)).toContain(conversationId);
    const session = await t.run(async (ctx) =>
      ctx.db
        .query("widgetSessions")
        .withIndex("by_token", (q) => q.eq("token", boot.sessionToken))
        .first()
    );
    expect(session?.identityVerified).toBe(true);
  });

  it("identify merges the anonymous visitor into the verified contact", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    const { contactId, conversationId } = await seedContact(workspaceId, {
      externalUserId: CONTACT_USER_ID,
      identityVerified: true,
    });

    const boot = await t.mutation(BOOT, { workspaceId, sessionId: "session_before_login" });
    const anonymousConversationId = await addConversation(workspaceId, boot.visitor._id);

    const merged = await t.mutation(IDENTIFY, {
      visitorId: boot.visitor._id,
      sessionToken: boot.sessionToken,
      externalUserId: CONTACT_USER_ID,
      userHash: userHash(CONTACT_USER_ID),
    });

    expect(merged?._id).toBe(contactId);
    expect(await getVisitor(boot.visitor._id)).toBeNull();
    const visible = await listConversationIds(workspaceId, boot.sessionToken);
    expect(visible).toContain(conversationId);
    expect(visible).toContain(anonymousConversationId);

    const mergeLog = await t.run(async (ctx) =>
      ctx.db
        .query("auditLogs")
        .withIndex("by_workspace_action", (q) =>
          q.eq("workspaceId", workspaceId).eq("action", "visitor.merged")
        )
        .first()
    );
    expect((mergeLog?.metadata as { reason?: string } | undefined)?.reason).toBe(
      "verified_identity"
    );
  });

  it("does not attach to a contact that only shares the e-mail: the HMAC signs the user id", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    const { contactId, conversationId } = await seedContact(workspaceId);

    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_other_user",
      email: CONTACT_EMAIL,
      externalUserId: "user-7",
      userHash: userHash("user-7"),
    });

    expect(boot.visitor._id).not.toBe(contactId);
    expect(boot.visitor.identityVerified).toBe(true);
    expect(await listConversationIds(workspaceId, boot.sessionToken)).not.toContain(
      conversationId
    );
  });

  it("does not attach to a visitor whose same user id was never verified", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    // Planted by an anonymous visitor who typed the user id without a hash
    const { contactId: plantedId, conversationId: plantedConversationId } = await seedContact(
      workspaceId,
      { externalUserId: CONTACT_USER_ID, email: undefined }
    );

    const boot = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_real_user",
      externalUserId: CONTACT_USER_ID,
      userHash: userHash(CONTACT_USER_ID),
    });

    expect(boot.visitor._id).not.toBe(plantedId);
    expect(await listConversationIds(workspaceId, boot.sessionToken)).not.toContain(
      plantedConversationId
    );
  });

  it("a browser left signed in as another verified user does not hand its contact over", async () => {
    const workspaceId = await seedWorkspace({ identityVerification: "optional" });
    const first = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_shared_computer",
      externalUserId: "user-a",
      userHash: userHash("user-a"),
    });
    const firstConversationId = await addConversation(workspaceId, first.visitor._id);

    const second = await t.mutation(BOOT, {
      workspaceId,
      sessionId: "session_shared_computer",
      externalUserId: "user-b",
      userHash: userHash("user-b"),
    });

    expect(second.visitor._id).not.toBe(first.visitor._id);
    expect(await listConversationIds(workspaceId, second.sessionToken)).not.toContain(
      firstConversationId
    );
  });
});
