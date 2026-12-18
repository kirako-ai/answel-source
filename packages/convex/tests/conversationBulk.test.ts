import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { startWorkspaceTrial } from "../convex/billing/access";

/** Bulk actions on inbox conversations (#186), through the real `conversationBulk` mutations. */

const modules = import.meta.glob("../convex/**/*.ts");

let t: ReturnType<typeof convexTest>;
let previousStripeKey: string | undefined;

beforeEach(() => {
  // Scheduled notifications stay pending, so the tests can read them
  vi.useFakeTimers();
  previousStripeKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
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

async function addConversations(
  workspaceId: Id<"workspaces">,
  count: number,
  status: "open" | "closed" = "open"
): Promise<Id<"conversations">[]> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const ids: Id<"conversations">[] = [];
    for (let i = 0; i < count; i += 1) {
      ids.push(
        await ctx.db.insert("conversations", {
          workspaceId,
          status,
          createdAt: now,
          updatedAt: now,
          lastMessageAt: now,
        })
      );
    }
    return ids;
  });
}

async function seed() {
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", createdAt: now });
    await startWorkspaceTrial(ctx, workspaceId, now);
    const otherWorkspaceId = await ctx.db.insert("workspaces", { name: "Other", createdAt: now });
    await startWorkspaceTrial(ctx, otherWorkspaceId, now);
    const tagId = await ctx.db.insert("tags", {
      workspaceId,
      name: "VIP",
      createdAt: now,
      updatedAt: now,
    });
    const otherTagId = await ctx.db.insert("tags", {
      workspaceId: otherWorkspaceId,
      name: "VIP",
      createdAt: now,
      updatedAt: now,
    });
    return { workspaceId, otherWorkspaceId, tagId, otherTagId };
  });
  const alice = await addMember(ids.workspaceId, "alice@example.com", "admin");
  const bob = await addMember(ids.workspaceId, "bob@example.com", "agent");
  const vera = await addMember(ids.workspaceId, "vera@example.com", "viewer");
  const mallory = await addMember(ids.otherWorkspaceId, "mallory@example.com", "admin");
  return { ...ids, alice, bob, vera, mallory };
}

async function getConversations(ids: Id<"conversations">[]) {
  return await t.run(async (ctx) => Promise.all(ids.map((id) => ctx.db.get(id))));
}

async function assignmentNotifications() {
  const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  return scheduled.filter((job) => job.name.includes("notifyAssignment"));
}

async function tagsOf(conversationId: Id<"conversations">) {
  return await t.run(async (ctx) =>
    (
      await ctx.db
        .query("conversationTags")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .collect()
    ).map((link) => link.tagId)
  );
}

describe("conversationBulk.assign", () => {
  it("assigns every conversation and notifies the assignee once per conversation", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 3);

    const result = await as(s.alice).mutation(api.conversationBulk.assign, {
      workspaceId: s.workspaceId,
      ids,
      agentId: s.bob.userId,
    });

    expect(result).toEqual({ succeeded: ids, failed: [] });
    const conversations = await getConversations(ids);
    expect(conversations.every((c) => c?.assignedAgentId === s.bob.userId)).toBe(true);
    const notifications = await assignmentNotifications();
    expect(notifications.map((job) => job.args[0].conversationId).sort()).toEqual([...ids].sort());
  });

  it("assigns to me without a notification, and unassigns", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 2);

    await as(s.bob).mutation(api.conversationBulk.assign, {
      workspaceId: s.workspaceId,
      ids,
      agentId: s.bob.userId,
    });
    expect(await assignmentNotifications()).toHaveLength(0);

    await as(s.bob).mutation(api.conversationBulk.assign, {
      workspaceId: s.workspaceId,
      ids,
      agentId: null,
    });
    const conversations = await getConversations(ids);
    expect(conversations.every((c) => c?.assignedAgentId === undefined)).toBe(true);
  });

  it("reports conversations of another workspace as failed, and leaves them untouched", async () => {
    const s = await seed();
    const [ours] = await addConversations(s.workspaceId, 1);
    const [theirs] = await addConversations(s.otherWorkspaceId, 1);

    const result = await as(s.alice).mutation(api.conversationBulk.assign, {
      workspaceId: s.workspaceId,
      ids: [ours, theirs],
      agentId: s.alice.userId,
    });

    expect(result).toEqual({ succeeded: [ours], failed: [{ id: theirs, reason: "not_found" }] });
    const [, theirConversation] = await getConversations([ours, theirs]);
    expect(theirConversation?.assignedAgentId).toBeUndefined();
  });

  it("refuses an assignee outside the workspace, and members without the permission", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 2);

    await expect(
      as(s.alice).mutation(api.conversationBulk.assign, {
        workspaceId: s.workspaceId,
        ids,
        agentId: s.mallory.userId,
      })
    ).rejects.toThrow(/not a member/);
    // A viewer cannot reply, so is never assigned (#180)
    await expect(
      as(s.alice).mutation(api.conversationBulk.assign, {
        workspaceId: s.workspaceId,
        ids,
        agentId: s.vera.userId,
      })
    ).rejects.toThrow();
    await expect(
      as(s.vera).mutation(api.conversationBulk.assign, {
        workspaceId: s.workspaceId,
        ids,
        agentId: s.vera.userId,
      })
    ).rejects.toThrow(/Permission denied/);
    await expect(
      as(s.mallory).mutation(api.conversationBulk.assign, {
        workspaceId: s.workspaceId,
        ids,
        agentId: null,
      })
    ).rejects.toThrow(/Not a member/);
    await expect(
      t.mutation(api.conversationBulk.assign, { workspaceId: s.workspaceId, ids, agentId: null })
    ).rejects.toThrow();

    const conversations = await getConversations(ids);
    expect(conversations.every((c) => c?.assignedAgentId === undefined)).toBe(true);
  });

  it("accepts at most 100 conversations at once", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 101);

    await expect(
      as(s.alice).mutation(api.conversationBulk.assign, {
        workspaceId: s.workspaceId,
        ids,
        agentId: s.alice.userId,
      })
    ).rejects.toThrow(/At most 100/);

    const result = await as(s.alice).mutation(api.conversationBulk.assign, {
      workspaceId: s.workspaceId,
      ids: ids.slice(0, 100),
      agentId: s.alice.userId,
    });
    expect(result.succeeded).toHaveLength(100);
  });

  it("refuses an empty selection", async () => {
    const s = await seed();
    await expect(
      as(s.alice).mutation(api.conversationBulk.assign, {
        workspaceId: s.workspaceId,
        ids: [],
        agentId: null,
      })
    ).rejects.toThrow(/at least one/);
  });
});

describe("conversationBulk.updateStatus", () => {
  it("closes conversations, records the resolution, and reopens them", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 2);

    const closed = await as(s.bob).mutation(api.conversationBulk.updateStatus, {
      workspaceId: s.workspaceId,
      ids,
      status: "closed",
    });
    expect(closed.succeeded).toEqual(ids);
    let conversations = await getConversations(ids);
    expect(conversations.every((c) => c?.status === "closed" && c.resolvedAt)).toBe(true);

    await as(s.bob).mutation(api.conversationBulk.updateStatus, {
      workspaceId: s.workspaceId,
      ids,
      status: "open",
    });
    conversations = await getConversations(ids);
    expect(conversations.every((c) => c?.status === "open" && c.resolvedAt === undefined)).toBe(
      true
    );
  });

  it("needs the close permission", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 1);
    await expect(
      as(s.vera).mutation(api.conversationBulk.updateStatus, {
        workspaceId: s.workspaceId,
        ids,
        status: "closed",
      })
    ).rejects.toThrow(/Permission denied/);
  });
});

describe("conversationBulk.addTag and removeTag", () => {
  it("tags and untags conversations, without duplicating a tag", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 2);

    await as(s.bob).mutation(api.conversationBulk.addTag, {
      workspaceId: s.workspaceId,
      ids: [ids[0]],
      tagId: s.tagId,
    });
    const added = await as(s.bob).mutation(api.conversationBulk.addTag, {
      workspaceId: s.workspaceId,
      ids,
      tagId: s.tagId,
    });
    expect(added.succeeded).toEqual(ids);
    expect(await tagsOf(ids[0])).toEqual([s.tagId]);
    expect(await tagsOf(ids[1])).toEqual([s.tagId]);

    await as(s.bob).mutation(api.conversationBulk.removeTag, {
      workspaceId: s.workspaceId,
      ids,
      tagId: s.tagId,
    });
    expect(await tagsOf(ids[0])).toEqual([]);
    expect(await tagsOf(ids[1])).toEqual([]);
  });

  it("refuses another workspace's tag and members without the permission", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 1);

    await expect(
      as(s.alice).mutation(api.conversationBulk.addTag, {
        workspaceId: s.workspaceId,
        ids,
        tagId: s.otherTagId,
      })
    ).rejects.toThrow(/not found/i);
    await expect(
      as(s.vera).mutation(api.conversationBulk.addTag, {
        workspaceId: s.workspaceId,
        ids,
        tagId: s.tagId,
      })
    ).rejects.toThrow(/Permission denied/);
    await expect(
      as(s.alice).mutation(api.conversationBulk.removeTag, {
        workspaceId: s.workspaceId,
        ids,
        tagId: s.otherTagId,
      })
    ).rejects.toThrow(/not found/i);
    await expect(
      as(s.vera).mutation(api.conversationBulk.removeTag, {
        workspaceId: s.workspaceId,
        ids,
        tagId: s.tagId,
      })
    ).rejects.toThrow(/Permission denied/);
    await expect(
      as(s.mallory).mutation(api.conversationBulk.removeTag, {
        workspaceId: s.workspaceId,
        ids,
        tagId: s.tagId,
      })
    ).rejects.toThrow(/Not a member/);
    await expect(
      t.mutation(api.conversationBulk.removeTag, {
        workspaceId: s.workspaceId,
        ids,
        tagId: s.tagId,
      })
    ).rejects.toThrow();
    expect(await tagsOf(ids[0])).toEqual([]);
  });

  it("reports cross-workspace conversations as failed when adding or removing a tag", async () => {
    const s = await seed();
    const [ours] = await addConversations(s.workspaceId, 1);
    const [theirs] = await addConversations(s.otherWorkspaceId, 1);
    await as(s.mallory).mutation(api.conversationBulk.addTag, {
      workspaceId: s.otherWorkspaceId,
      ids: [theirs],
      tagId: s.otherTagId,
    });

    const added = await as(s.alice).mutation(api.conversationBulk.addTag, {
      workspaceId: s.workspaceId,
      ids: [ours, theirs],
      tagId: s.tagId,
    });
    expect(added).toEqual({ succeeded: [ours], failed: [{ id: theirs, reason: "not_found" }] });
    expect(await tagsOf(ours)).toEqual([s.tagId]);
    expect(await tagsOf(theirs)).toEqual([s.otherTagId]);

    const removed = await as(s.alice).mutation(api.conversationBulk.removeTag, {
      workspaceId: s.workspaceId,
      ids: [ours, theirs],
      tagId: s.tagId,
    });
    expect(removed).toEqual({ succeeded: [ours], failed: [{ id: theirs, reason: "not_found" }] });
    expect(await tagsOf(ours)).toEqual([]);
    expect(await tagsOf(theirs)).toEqual([s.otherTagId]);
  });
});

describe("conversationBulk.createAndAddTag (#478)", () => {
  it("creates a tag, applies it to all selected conversations, and surfaces it in listForInbox", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 2);

    const result = await as(s.bob).mutation(api.conversationBulk.createAndAddTag, {
      workspaceId: s.workspaceId,
      ids,
      name: "  Priority  ",
    });

    expect(result).toEqual({ succeeded: ids, failed: [] });
    const workspaceTags = await as(s.bob).query(api.tags.list, { workspaceId: s.workspaceId });
    const priorityTag = workspaceTags.find((tag) => tag.name === "Priority");
    expect(priorityTag).toBeDefined();
    expect(await tagsOf(ids[0])).toEqual([priorityTag!._id]);
    expect(await tagsOf(ids[1])).toEqual([priorityTag!._id]);

    const inbox = await as(s.bob).query(api.conversations.listForInbox, {
      workspaceId: s.workspaceId,
    });
    const rows = inbox.conversations.filter((conv) => ids.includes(conv._id));
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.tags).toEqual([{ _id: priorityTag!._id, name: "Priority" }]);
    }
  });

  it("reuses an existing tag with the same name without duplicating it", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 2);

    const result = await as(s.bob).mutation(api.conversationBulk.createAndAddTag, {
      workspaceId: s.workspaceId,
      ids,
      name: " VIP ",
    });

    expect(result).toEqual({ succeeded: ids, failed: [] });
    const workspaceTags = await as(s.bob).query(api.tags.list, { workspaceId: s.workspaceId });
    expect(workspaceTags.filter((tag) => tag.name === "VIP")).toHaveLength(1);
    expect(await tagsOf(ids[0])).toEqual([s.tagId]);
    expect(await tagsOf(ids[1])).toEqual([s.tagId]);
  });

  it("rejects blank or overly long tag names", async () => {
    const s = await seed();
    const ids = await addConversations(s.workspaceId, 1);

    await expect(
      as(s.alice).mutation(api.conversationBulk.createAndAddTag, {
        workspaceId: s.workspaceId,
        ids,
        name: "   ",
      })
    ).rejects.toThrow(/required/i);
    await expect(
      as(s.alice).mutation(api.conversationBulk.createAndAddTag, {
        workspaceId: s.workspaceId,
        ids,
        name: "x".repeat(51),
      })
    ).rejects.toThrow(/at most 50/i);
  });

  it("checks permissions and does not create an orphan tag when all targets belong to another workspace", async () => {
    const s = await seed();
    const [ours] = await addConversations(s.workspaceId, 1);
    const [theirs] = await addConversations(s.otherWorkspaceId, 1);
    const assignOnly = await addMember(s.workspaceId, "assign-only@example.com", "agent", [
      "conversations.read",
      "conversations.assign",
    ]);

    await expect(
      as(s.vera).mutation(api.conversationBulk.createAndAddTag, {
        workspaceId: s.workspaceId,
        ids: [ours],
        name: "Blocked",
      })
    ).rejects.toThrow(/Permission denied/);

    // Creating a new tag requires checklists.manage in addition to conversations.assign
    await expect(
      as(assignOnly).mutation(api.conversationBulk.createAndAddTag, {
        workspaceId: s.workspaceId,
        ids: [ours],
        name: "BrandNew",
      })
    ).rejects.toThrow(/Permission denied: checklists.manage/);

    // Reusing an existing workspace tag only needs conversations.assign
    const reused = await as(assignOnly).mutation(api.conversationBulk.createAndAddTag, {
      workspaceId: s.workspaceId,
      ids: [ours],
      name: "VIP",
    });
    expect(reused).toEqual({ succeeded: [ours], failed: [] });

    // All targets outside the workspace -> failed, and no orphan tag created
    const foreignOnly = await as(s.alice).mutation(api.conversationBulk.createAndAddTag, {
      workspaceId: s.workspaceId,
      ids: [theirs],
      name: "Orphan",
    });
    expect(foreignOnly).toEqual({ succeeded: [], failed: [{ id: theirs, reason: "not_found" }] });
    const workspaceTags = await as(s.alice).query(api.tags.list, { workspaceId: s.workspaceId });
    expect(workspaceTags.some((tag) => tag.name === "Orphan")).toBe(false);
    expect(await tagsOf(theirs)).toEqual([]);
  });
});
