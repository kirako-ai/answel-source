import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Internal notes in the inbox (#24): members see them, the visitor never does. */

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
  role: "admin" | "agent",
  name?: string
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { email, name, workspaceId, role, createdAt: now });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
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

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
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
    await ctx.db.insert("messages", {
      conversationId,
      senderId: visitorId,
      senderType: "visitor",
      content: "Hello, my invoice is wrong",
      createdAt: now,
    });
    return { workspaceId, otherWorkspaceId, visitorId, conversationId };
  });
  const alice = await addMember(ids.workspaceId, "alice@example.com", "admin", "Alice");
  const bob = await addMember(ids.workspaceId, "bob@example.com", "agent", "Bob");
  const mallory = await addMember(ids.otherWorkspaceId, "mallory@example.com", "admin");
  return { ...ids, alice, bob, mallory };
}

const NOTE = "Refund approved by finance, reply tomorrow";

describe("internal notes", () => {
  it("a member adds a note and another member sees it", async () => {
    const s = await seed();
    const noteId = await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: `  ${NOTE}  `,
    });

    const notes = await as(s.bob).query(api.conversationNotes.list, {
      conversationId: s.conversationId,
    });
    expect(notes).toEqual([
      expect.objectContaining({
        _id: noteId,
        authorId: s.alice.userId,
        authorName: "Alice",
        content: NOTE,
      }),
    ]);
  });

  it("changes nothing the visitor sees and notifies no one", async () => {
    const s = await seed();
    const before = await t.run((ctx) => ctx.db.get(s.conversationId));
    await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: NOTE,
    });

    const after = await t.run((ctx) => ctx.db.get(s.conversationId));
    expect(after).toEqual(before);
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled).toHaveLength(0);
  });

  it("never reaches the visitor's thread", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: NOTE,
    });

    const visitorThread = await t.query(api.messages.list, {
      conversationId: s.conversationId,
      visitorId: s.visitorId,
    });
    expect(visitorThread.map((message) => message.content)).toEqual(["Hello, my invoice is wrong"]);
    expect(JSON.stringify(visitorThread)).not.toContain(NOTE);

    // Notes are not messages for members either: the agent thread is unchanged
    const memberThread = await as(s.bob).query(api.messages.list, {
      conversationId: s.conversationId,
    });
    expect(JSON.stringify(memberThread)).not.toContain(NOTE);
  });

  it("is out of reach of anyone outside the workspace", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: NOTE,
    });

    await expect(
      t.query(api.conversationNotes.list, { conversationId: s.conversationId })
    ).rejects.toThrow(/Not authenticated/);
    await expect(
      as(s.mallory).query(api.conversationNotes.list, { conversationId: s.conversationId })
    ).rejects.toThrow();
    await expect(
      as(s.mallory).mutation(api.conversationNotes.add, {
        conversationId: s.conversationId,
        content: "Injected",
      })
    ).rejects.toThrow();
  });

  it("refuses an empty note", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.conversationNotes.add, {
        conversationId: s.conversationId,
        content: "   ",
      })
    ).rejects.toThrow(/cannot be empty/);
  });

  it("can be deleted by its author only", async () => {
    const s = await seed();
    const noteId = await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: NOTE,
    });

    await expect(as(s.bob).mutation(api.conversationNotes.remove, { id: noteId })).rejects.toThrow(
      /Only the author/
    );
    await as(s.alice).mutation(api.conversationNotes.remove, { id: noteId });
    expect(
      await as(s.bob).query(api.conversationNotes.list, { conversationId: s.conversationId })
    ).toEqual([]);
  });

  it("is refused in a read-only workspace", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
    const s = await seed();
    await t.run(async (ctx) => {
      const subscription = await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", s.workspaceId))
        .unique();
      await ctx.db.patch(subscription!._id, {
        status: "trial_expired",
        trialEndsAt: Date.now() - 1000,
        readOnlySince: Date.now() - 1000,
      });
    });

    await expect(
      as(s.alice).mutation(api.conversationNotes.add, {
        conversationId: s.conversationId,
        content: NOTE,
      })
    ).rejects.toThrow(/read-only/);
  });

  it("is left out of the visitor's data export and kept in the workspace export", async () => {
    const s = await seed();
    await as(s.alice).mutation(api.conversationNotes.add, {
      conversationId: s.conversationId,
      content: NOTE,
    });

    const visitorExport = await as(s.alice).query(api.privacy.exportVisitorData, {
      visitorId: s.visitorId,
    });
    expect(JSON.stringify(visitorExport)).not.toContain(NOTE);

    const page = await as(s.alice).query(api.privacy.exportWorkspaceDataPage, {
      workspaceId: s.workspaceId,
      table: "conversations",
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(JSON.stringify(page.rows)).toContain(NOTE);
  });
});

describe("visitor-side code never reads internal notes", () => {
  // Every server file that touches the notes table. Adding one means checking that it is never
  // reachable by a visitor (widget, SDK, e-mail, AI agent, public API) before listing it here.
  const ALLOWED = new Set([
    "conversationNotes.ts",
    "dataDeletion.ts",
    // Member-only inbox search (#447): requires conversations.read; never reachable by visitors
    "inboxSearch.ts",
    "privacy.ts",
    // Public API (#33): a workspace's secret key, for its team; the widget never reaches it
    "publicApi/routes/conversations.ts",
    "publicApi/serializers.ts",
    "schema/inboxNoteTables.ts",
    // Internal-only demo workspace seeder gated by ALLOW_TEST_DATA; never reachable by visitors
    "testData/demoWorkspace.ts",
    // Internal-only seeder of the product demo workspace (#417): needs the workspace owner's e-mail
    "testData/appleDemo.ts",
  ]);

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "_generated" ? [] : sourceFiles(path);
      }
      return entry.name.endsWith(".ts") ? [path] : [];
    });
  }

  it("only lists the notes table in member-only modules", () => {
    const root = join(__dirname, "..", "convex");
    const readers = sourceFiles(root)
      .filter((file) => readFileSync(file, "utf8").includes("conversationNotes"))
      .map((file) => relative(root, file).split(sep).join("/"));
    expect(readers.sort()).toEqual([...ALLOWED].sort());
  });
});
