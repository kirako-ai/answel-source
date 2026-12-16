import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Inbox search (#185), through the real `inboxSearch.search` query. */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  if (previousStripeKey !== undefined) {
    process.env.STRIPE_SECRET_KEY = previousStripeKey;
  }
});

type Member = { userId: Id<"users">; sessionId: Id<"authSessions"> };

async function addMember(
  workspaceId: Id<"workspaces">,
  email: string,
  role: "admin" | "agent" | "viewer",
  permissions?: string[]
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
      workspaceId,
      role: role === "admin" ? "admin" : "agent",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", {
      userId,
      workspaceId,
      role,
      ...(permissions ? { permissions } : {}),
      createdAt: now,
    });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 3_600_000,
    });
    return { userId, sessionId };
  });
}

function as(member: Member) {
  return t.withIdentity({ subject: `${member.userId}|${member.sessionId}` });
}

// convex-test cannot search documents that lack the search field, so every visitor gets a
// name and an e-mail (Convex itself leaves such documents out of the index).
async function addVisitor(
  workspaceId: Id<"workspaces">,
  fields: { name?: string; email?: string } = {}
): Promise<Id<"visitors">> {
  return await t.run(async (ctx) =>
    ctx.db.insert("visitors", {
      sessionId: `session_${Math.random()}`,
      workspaceId,
      createdAt: Date.now(),
      name: fields.name ?? "Visitor",
      email: fields.email ?? "visitor@example.com",
    })
  );
}

async function addConversation(
  workspaceId: Id<"workspaces">,
  visitorId: Id<"visitors">,
  fields: {
    status?: "open" | "closed";
    channel?: "chat" | "email";
    assignedAgentId?: Id<"users">;
    lastMessageAt?: number;
    messages?: string[];
    // Write messages without workspaceId, as before #185
    legacyMessages?: boolean;
  } = {}
): Promise<Id<"conversations">> {
  return await t.run(async (ctx) => {
    const now = fields.lastMessageAt ?? Date.now();
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: fields.status ?? "open",
      channel: fields.channel,
      assignedAgentId: fields.assignedAgentId,
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
    });
    for (const content of fields.messages ?? []) {
      await ctx.db.insert("messages", {
        conversationId,
        ...(fields.legacyMessages ? {} : { workspaceId }),
        senderId: visitorId,
        senderType: "visitor",
        content,
        createdAt: now,
      });
    }
    return conversationId;
  });
}

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
    return { workspaceId, otherWorkspaceId };
  });
  const alice = await addMember(ids.workspaceId, "alice@example.com", "admin");
  const vera = await addMember(ids.workspaceId, "vera@example.com", "viewer");
  const mallory = await addMember(ids.otherWorkspaceId, "mallory@example.com", "admin");
  return { ...ids, alice, vera, mallory };
}

async function search(
  member: Member,
  args: {
    workspaceId: Id<"workspaces">;
    text?: string;
    status?: "open" | "closed" | "snoozed";
    assignee?: "me" | "unassigned" | Id<"users">;
    channel?: "chat" | "email";
    tagId?: Id<"tags">;
    lastMessageFrom?: number;
    lastMessageTo?: number;
    limit?: number;
  }
) {
  return await as(member).query(api.inboxSearch.search, args);
}

describe("inboxSearch.search", () => {
  it("finds conversations by message content, one result per conversation with a snippet", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const refund = await addConversation(s.workspaceId, visitor, {
      messages: ["Hello there", "I would like a refund for my order", "refund please"],
    });
    await addConversation(s.workspaceId, visitor, { messages: ["Where is my parcel?"] });

    const result = await search(s.alice, { workspaceId: s.workspaceId, text: "refund" });

    expect(result.terms).toEqual(["refund"]);
    expect(result.conversations.map((c) => c._id)).toEqual([refund]);
    const match = result.conversations[0]?.match;
    expect(match?.snippet.toLowerCase()).toContain("refund");
    expect(result.conversations[0]?.matchedContact).toBe(false);
    // Enriched like an inbox row
    expect(result.conversations[0]?.lastMessage?.content).toBe("refund please");
  });

  // Relevance ranking itself belongs to Convex (BM25) and is not reproduced by convex-test:
  // these checks cover prefix matching, several words, and punctuation in the text.
  it("matches the last word as a prefix and accepts several words and punctuation", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const both = await addConversation(s.workspaceId, visitor, {
      messages: ["The invoice payment failed twice"],
    });
    const one = await addConversation(s.workspaceId, visitor, {
      messages: ["Can you resend the invoice?"],
    });
    await addConversation(s.workspaceId, visitor, { messages: ["Unrelated question"] });

    const prefix = await search(s.alice, { workspaceId: s.workspaceId, text: "invo" });
    expect(prefix.conversations.map((c) => c._id).sort()).toEqual([both, one].sort());

    const words = await search(s.alice, {
      workspaceId: s.workspaceId,
      text: "  Payment, failed! ",
    });
    expect(words.terms).toEqual(["payment", "failed"]);
    expect(words.conversations.map((c) => c._id)).toEqual([both]);
    expect(words.conversations[0]?.match?.snippet).toBe("The invoice payment failed twice");
  });

  it("finds conversations by contact name or e-mail, before message matches", async () => {
    const s = await seed();
    const jane = await addVisitor(s.workspaceId, { name: "Jane Doe", email: "jane@acme.io" });
    const other = await addVisitor(s.workspaceId, { name: "Bob" });
    const janeConversation = await addConversation(s.workspaceId, jane, {
      messages: ["Hi"],
    });
    const mention = await addConversation(s.workspaceId, other, {
      messages: ["Jane told me to write to you"],
    });

    const byName = await search(s.alice, { workspaceId: s.workspaceId, text: "jane" });
    expect(byName.conversations.map((c) => c._id)).toEqual([janeConversation, mention]);
    expect(byName.conversations[0]?.matchedContact).toBe(true);
    expect(byName.conversations[1]?.matchedContact).toBe(false);

    const byEmail = await search(s.alice, { workspaceId: s.workspaceId, text: "jane@acme.io" });
    expect(byEmail.conversations[0]?._id).toBe(janeConversation);
  });

  it("combines the text with status, assignee, channel, tag and date filters", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const day = 86_400_000;
    const now = Date.now();
    const openMine = await addConversation(s.workspaceId, visitor, {
      assignedAgentId: s.alice.userId,
      messages: ["billing question"],
    });
    const closedEmail = await addConversation(s.workspaceId, visitor, {
      status: "closed",
      channel: "email",
      messages: ["billing by email"],
    });
    const oldOne = await addConversation(s.workspaceId, visitor, {
      lastMessageAt: now - 40 * day,
      messages: ["old billing thread"],
    });
    const tagId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("tags", {
        workspaceId: s.workspaceId,
        name: "VIP",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("conversationTags", {
        conversationId: closedEmail,
        tagId: id,
        createdAt: now,
      });
      return id;
    });

    const ids = async (args: Omit<Parameters<typeof search>[1], "workspaceId">) =>
      (
        await search(s.alice, { workspaceId: s.workspaceId, text: "billing", ...args })
      ).conversations
        .map((c) => c._id)
        .sort();

    expect(await ids({ status: "closed" })).toEqual([closedEmail]);
    expect(await ids({ assignee: "me" })).toEqual([openMine]);
    expect(await ids({ assignee: s.alice.userId })).toEqual([openMine]);
    expect(await ids({ assignee: "unassigned" })).toEqual([closedEmail, oldOne].sort());
    expect(await ids({ channel: "email" })).toEqual([closedEmail]);
    expect(await ids({ channel: "chat" })).toEqual([openMine, oldOne].sort());
    expect(await ids({ tagId })).toEqual([closedEmail]);
    expect(await ids({ lastMessageFrom: now - 30 * day })).toEqual([openMine, closedEmail].sort());
    expect(await ids({ lastMessageTo: now - 30 * day })).toEqual([oldOne]);
  });

  it("lists conversations by filters alone when there is no text, most recent first", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const now = Date.now();
    const older = await addConversation(s.workspaceId, visitor, {
      channel: "email",
      lastMessageAt: now - 1000,
    });
    const newer = await addConversation(s.workspaceId, visitor, {
      channel: "email",
      lastMessageAt: now,
    });
    await addConversation(s.workspaceId, visitor, { channel: "chat" });

    const result = await search(s.alice, { workspaceId: s.workspaceId, channel: "email" });
    expect(result.conversations.map((c) => c._id)).toEqual([newer, older]);
    expect(result.conversations[0]?.match).toBeNull();
  });

  it("never returns another workspace's conversations, contacts or tags", async () => {
    const s = await seed();
    const ours = await addVisitor(s.workspaceId, { name: "Secret Sam" });
    const theirs = await addVisitor(s.otherWorkspaceId, { name: "Secret Sam" });
    const ourConversation = await addConversation(s.workspaceId, ours, {
      messages: ["secret plan"],
    });
    await addConversation(s.otherWorkspaceId, theirs, { messages: ["secret plan"] });
    const theirTag = await t.run(async (ctx) =>
      ctx.db.insert("tags", {
        workspaceId: s.otherWorkspaceId,
        name: "Theirs",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
    );

    const result = await search(s.alice, { workspaceId: s.workspaceId, text: "secret" });
    expect(result.conversations.map((c) => c._id)).toEqual([ourConversation]);

    // A member of another workspace sees nothing of this one
    const outsider = await search(s.mallory, { workspaceId: s.workspaceId, text: "secret" });
    expect(outsider.conversations).toEqual([]);

    // Another workspace's tag gives no result
    const withTheirTag = await search(s.alice, { workspaceId: s.workspaceId, tagId: theirTag });
    expect(withTheirTag.conversations).toEqual([]);
  });

  it("needs conversations.read: a viewer can search, an unauthenticated caller gets nothing", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    await addConversation(s.workspaceId, visitor, { messages: ["visible to viewers"] });

    const asViewer = await search(s.vera, { workspaceId: s.workspaceId, text: "visible" });
    expect(asViewer.conversations).toHaveLength(1);

    const anonymous = await t.query(api.inboxSearch.search, {
      workspaceId: s.workspaceId,
      text: "visible",
    });
    expect(anonymous.conversations).toEqual([]);
  });

  it("finds messages written before #185 once the backfill has run", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const legacy = await addConversation(s.workspaceId, visitor, {
      messages: ["legacy wording"],
      legacyMessages: true,
    });

    const before = await search(s.alice, { workspaceId: s.workspaceId, text: "legacy" });
    expect(before.conversations).toEqual([]);

    await t.mutation(internal.migrations.backfillMessageWorkspaceId.migrate, {});
    const after = await search(s.alice, { workspaceId: s.workspaceId, text: "legacy" });
    expect(after.conversations.map((c) => c._id)).toEqual([legacy]);
  });

  it("finds conversations by a word present only in a message translation (#447)", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const conversationId = await addConversation(s.workspaceId, visitor, {
      messages: ["Bonjour, ma facture comporte une erreur"],
    });
    const messageId = await t.run(async (ctx) => {
      const msg = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .first();
      return msg!._id;
    });

    await t.mutation(internal.translation.applyIncoming, {
      messageId,
      teamLanguage: "en",
      detectedLanguage: "fr",
      translatedText: "Hello, my invoice contains a discrepancy",
      usage: { inputTokens: 20, outputTokens: 10 },
    });

    const result = await search(s.alice, {
      workspaceId: s.workspaceId,
      text: "discrepancy",
    });

    expect(result.conversations.map((c) => c._id)).toEqual([conversationId]);
    expect(result.conversations[0]?.match).toMatchObject({
      kind: "message",
      messageId,
    });
    expect(result.conversations[0]?.match?.snippet.toLowerCase()).toContain("discrepancy");
  });

  it("finds pre-existing translated messages once the translation backfill has run (#447)", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const conversationId = await addConversation(s.workspaceId, visitor, {
      messages: ["Ich habe eine Frage"],
    });
    await t.run(async (ctx) => {
      const msg = await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .first();
      await ctx.db.patch(msg!._id, {
        translation: {
          text: "I have a reimbursement inquiry",
          sourceLanguage: "de",
          targetLanguage: "en",
        },
      });
    });

    const before = await search(s.alice, { workspaceId: s.workspaceId, text: "reimbursement" });
    expect(before.conversations).toEqual([]);

    await t.mutation(internal.translation.backfillTranslationSearchIndex, {});

    const after = await search(s.alice, { workspaceId: s.workspaceId, text: "reimbursement" });
    expect(after.conversations.map((c) => c._id)).toEqual([conversationId]);
    expect(after.conversations[0]?.match?.snippet.toLowerCase()).toContain("reimbursement");
  });

  it("finds conversations by a word present only in an internal note, for authorized members only (#447)", async () => {
    const s = await seed();
    const visitor = await addVisitor(s.workspaceId);
    const otherVisitor = await addVisitor(s.otherWorkspaceId);
    const conversationId = await addConversation(s.workspaceId, visitor, {
      messages: ["Just saying hello"],
    });
    const otherConversationId = await addConversation(s.otherWorkspaceId, otherVisitor, {
      messages: ["Hello from other workspace"],
    });

    const noteId = await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId,
      content: "Escalate this zebra-code account to finance",
    });
    await as(s.mallory).mutation(api.conversationNotes.add, {
      conversationId: otherConversationId,
      content: "Other workspace zebra-code note",
    });

    // Admin and viewer both hold conversations.read and can see notes
    const asAdmin = await search(s.alice, { workspaceId: s.workspaceId, text: "zebra-code" });
    expect(asAdmin.conversations.map((c) => c._id)).toEqual([conversationId]);
    expect(asAdmin.conversations[0]?.match).toMatchObject({
      kind: "note",
      noteId,
    });
    expect(asAdmin.conversations[0]?.match?.snippet.toLowerCase()).toContain("zebra-code");

    const asViewer = await search(s.vera, { workspaceId: s.workspaceId, text: "zebra-code" });
    expect(asViewer.conversations.map((c) => c._id)).toEqual([conversationId]);

    // A member whose custom permissions omit conversations.read gets nothing
    const restricted = await addMember(s.workspaceId, "restricted@example.com", "viewer", [
      "articles.read",
    ]);
    const asRestricted = await search(restricted, {
      workspaceId: s.workspaceId,
      text: "zebra-code",
    });
    expect(asRestricted.conversations).toEqual([]);

    // Unauthenticated callers and members of other workspaces cannot read notes via search
    const anonymous = await t.query(api.inboxSearch.search, {
      workspaceId: s.workspaceId,
      text: "zebra-code",
    });
    expect(anonymous.conversations).toEqual([]);

    const outsider = await search(s.mallory, { workspaceId: s.workspaceId, text: "zebra-code" });
    expect(outsider.conversations).toEqual([]);
  });
});
