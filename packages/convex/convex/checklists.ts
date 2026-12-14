import { v } from "convex/values";
import {
  mutation,
  query,
  internalMutation,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import {
  assertValidAudience,
  evaluateOperator,
  evaluateRule,
  isConditionOperator,
} from "./audienceRules";
import { getAuthenticatedUserFromSession } from "./auth";
import { hasPermission, requirePermission } from "./permissions";
import { resolveVisitorFromSession } from "./widgetSessions";
import {
  audienceRulesOrSegmentValidator,
  audienceRulesUpdateValidator,
  completionAttributeValidator,
} from "./validators";
import { createError } from "./utils/errors";

const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 500;
const DEFAULT_PROGRESS_LIMIT = 200;
const MAX_PROGRESS_LIMIT = 1000;
const DEFAULT_ELIGIBLE_LIMIT = 100;
const MAX_ELIGIBLE_LIMIT = 500;

function clampLimit(limit: number | undefined, defaultValue: number, maxValue: number): number {
  const normalized = limit ?? defaultValue;
  if (!Number.isFinite(normalized) || normalized <= 0) {
    return defaultValue;
  }
  return Math.min(Math.floor(normalized), maxValue);
}

type ChecklistTask = Doc<"checklists">["tasks"][number];

/** An attribute task needs a key and an operator of the audience rule builder. */
function assertValidTasks(tasks: ChecklistTask[] | undefined): void {
  for (const task of tasks ?? []) {
    if (task.completionType !== "auto_attribute") continue;
    const condition = task.completionAttribute;
    if (!condition || !condition.key.trim() || !isConditionOperator(condition.operator)) {
      throw createError("INVALID_INPUT", `Invalid attribute condition for task "${task.title}"`);
    }
  }
}

function isAttributeTaskComplete(task: ChecklistTask, visitor: Doc<"visitors">): boolean {
  const condition = task.completionAttribute;
  if (task.completionType !== "auto_attribute" || !condition) return false;
  if (!isConditionOperator(condition.operator)) return false;
  const attrs = visitor.customAttributes as Record<string, unknown> | undefined;
  return evaluateOperator(condition.operator, attrs?.[condition.key], condition.value);
}

async function resolveChecklistVisitor(
  ctx: QueryCtx | MutationCtx,
  args: {
    workspaceId: Id<"workspaces">;
    visitorId?: Id<"visitors">;
    sessionToken?: string;
  }
): Promise<Id<"visitors">> {
  const authUser = await getAuthenticatedUserFromSession(ctx);
  if (authUser) {
    await requirePermission(ctx, authUser._id, args.workspaceId, "checklists.manage");
    if (!args.visitorId) {
      throw createError("INVALID_INPUT", "visitorId is required for authenticated checklist access");
    }
    const visitor = (await ctx.db.get(args.visitorId)) as Doc<"visitors"> | null;
    if (!visitor || visitor.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Visitor not found in workspace");
    }
    return args.visitorId;
  }

  const resolved = await resolveVisitorFromSession(ctx, {
    sessionToken: args.sessionToken,
    workspaceId: args.workspaceId,
  });
  if (args.visitorId && args.visitorId !== resolved.visitorId) {
    throw createError("PERMISSION_DENIED", "Not authorized for requested visitor");
  }
  return resolved.visitorId;
}

const taskValidator = v.object({
  id: v.string(),
  title: v.string(),
  description: v.optional(v.string()),
  action: v.optional(
    v.object({
      type: v.union(v.literal("tour"), v.literal("url"), v.literal("event")),
      tourId: v.optional(v.id("tours")),
      url: v.optional(v.string()),
      eventName: v.optional(v.string()),
    })
  ),
  completionType: v.union(
    v.literal("manual"),
    v.literal("auto_event"),
    v.literal("auto_attribute")
  ),
  completionEvent: v.optional(v.string()),
  completionAttribute: v.optional(completionAttributeValidator),
});

// Task 3.1: Create checklist
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    tasks: v.array(taskValidator),
    targeting: v.optional(audienceRulesOrSegmentValidator),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, args.workspaceId, "checklists.manage");
    await assertValidAudience(ctx, args.targeting, args.workspaceId);
    assertValidTasks(args.tasks);

    const now = Date.now();
    return await ctx.db.insert("checklists", {
      workspaceId: args.workspaceId,
      name: args.name,
      description: args.description,
      tasks: args.tasks,
      targeting: args.targeting,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    });
  },
});

// Task 3.2: Update checklist
export const update = mutation({
  args: {
    id: v.id("checklists"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    tasks: v.optional(v.array(taskValidator)),
    targeting: v.optional(audienceRulesUpdateValidator),
    status: v.optional(v.union(v.literal("draft"), v.literal("active"), v.literal("archived"))),
  },
  handler: async (ctx, args) => {
    const { id, targeting, ...updates } = args;
    const existing = (await ctx.db.get(id)) as Doc<"checklists"> | null;
    if (!existing) throw createError("NOT_FOUND", "Checklist not found");

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, existing.workspaceId, "checklists.manage");
    await assertValidAudience(ctx, targeting, existing.workspaceId);
    assertValidTasks(args.tasks);

    await ctx.db.patch(id, {
      ...updates,
      // The editor saves `targeting`; it replaces any older `audienceRules`. Null removes it.
      ...(targeting !== undefined
        ? { targeting: targeting ?? undefined, audienceRules: undefined }
        : {}),
      updatedAt: Date.now(),
    });
    return id;
  },
});

// Task 3.3: Delete checklist
export const remove = mutation({
  args: { id: v.id("checklists") },
  handler: async (ctx, args) => {
    const existing = (await ctx.db.get(args.id)) as Doc<"checklists"> | null;
    if (!existing) throw createError("NOT_FOUND", "Checklist not found");

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      throw createError("NOT_AUTHENTICATED", "Not authenticated");
    }
    await requirePermission(ctx, user._id, existing.workspaceId, "checklists.manage");

    // Also delete all progress records
    const progressRecords = await ctx.db
      .query("checklistProgress")
      .withIndex("by_checklist", (q) => q.eq("checklistId", args.id))
      .collect();

    for (const record of progressRecords) {
      await ctx.db.delete(record._id);
    }

    await ctx.db.delete(args.id);
  },
});

// Task 3.4: List checklists
export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    status: v.optional(v.union(v.literal("draft"), v.literal("active"), v.literal("archived"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return [];
    }
    const canRead = await hasPermission(ctx, user._id, args.workspaceId, "checklists.manage");
    if (!canRead) {
      return [];
    }

    const limit = clampLimit(args.limit, DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT);
    let checklists;

    if (args.status) {
      checklists = await ctx.db
        .query("checklists")
        .withIndex("by_workspace_status", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("status", args.status!)
        )
        .order("desc")
        .take(limit);
    } else {
      checklists = await ctx.db
        .query("checklists")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .order("desc")
        .take(limit);
    }

    return checklists.sort((a, b) => b.createdAt - a.createdAt);
  },
});

// Get a single checklist
export const get = query({
  args: { id: v.id("checklists") },
  handler: async (ctx, args) => {
    const checklist = await ctx.db.get(args.id);
    if (!checklist) {
      return null;
    }

    const user = await getAuthenticatedUserFromSession(ctx);
    if (!user) {
      return null;
    }
    const canRead = await hasPermission(ctx, user._id, checklist.workspaceId, "checklists.manage");
    if (!canRead) {
      return null;
    }

    return checklist;
  },
});

// Task 3.5: Get user's checklist progress
export const getProgress = query({
  args: {
    visitorId: v.optional(v.id("visitors")),
    checklistId: v.id("checklists"),
    sessionToken: v.optional(v.string()),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const checklist = (await ctx.db.get(args.checklistId)) as Doc<"checklists"> | null;
    if (!checklist) {
      return null;
    }

    if (checklist.workspaceId !== args.workspaceId) {
      throw createError("PERMISSION_DENIED", "Checklist does not belong to workspace");
    }

    const visitorId = await resolveChecklistVisitor(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const progress = await ctx.db
      .query("checklistProgress")
      .withIndex("by_visitor_checklist", (q) =>
        q.eq("visitorId", visitorId).eq("checklistId", args.checklistId)
      )
      .first();

    return progress;
  },
});

// Get all progress for a visitor
export const getAllProgress = query({
  args: {
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    workspaceId: v.id("workspaces"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const visitorId = await resolveChecklistVisitor(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const limit = clampLimit(args.limit, DEFAULT_PROGRESS_LIMIT, MAX_PROGRESS_LIMIT);
    return await ctx.db
      .query("checklistProgress")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .order("desc")
      .take(limit);
  },
});

// Task 3.6: Complete a task
export const completeTask = mutation({
  args: {
    visitorId: v.optional(v.id("visitors")),
    checklistId: v.id("checklists"),
    taskId: v.string(),
    sessionToken: v.optional(v.string()),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const checklist = (await ctx.db.get(args.checklistId)) as Doc<"checklists"> | null;
    if (!checklist) throw createError("NOT_FOUND", "Checklist not found");
    if (checklist.workspaceId !== args.workspaceId) {
      throw createError("PERMISSION_DENIED", "Checklist does not belong to workspace");
    }
    const visitorId = await resolveChecklistVisitor(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    // Verify task exists
    const task = checklist.tasks.find((t) => t.id === args.taskId);
    if (!task) throw createError("NOT_FOUND", "Task not found");

    // Get or create progress
    let progress = await ctx.db
      .query("checklistProgress")
      .withIndex("by_visitor_checklist", (q) =>
        q.eq("visitorId", visitorId).eq("checklistId", args.checklistId)
      )
      .first();

    const now = Date.now();

    if (!progress) {
      // Create new progress record
      const progressId = await ctx.db.insert("checklistProgress", {
        visitorId,
        checklistId: args.checklistId,
        completedTaskIds: [args.taskId],
        startedAt: now,
      });
      progress = (await ctx.db.get(progressId)) as Doc<"checklistProgress"> | null;
    } else {
      // Update existing progress
      if (!progress.completedTaskIds.includes(args.taskId)) {
        const newCompletedTasks = [...progress.completedTaskIds, args.taskId];
        const allCompleted = checklist.tasks.every((t) => newCompletedTasks.includes(t.id));

        await ctx.db.patch(progress._id, {
          completedTaskIds: newCompletedTasks,
          completedAt: allCompleted ? now : undefined,
        });
      }
    }

    return progress;
  },
});

// Uncomplete a task (for manual tasks)
export const uncompleteTask = mutation({
  args: {
    visitorId: v.optional(v.id("visitors")),
    checklistId: v.id("checklists"),
    taskId: v.string(),
    sessionToken: v.optional(v.string()),
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const checklist = (await ctx.db.get(args.checklistId)) as Doc<"checklists"> | null;
    if (!checklist) {
      throw createError("NOT_FOUND", "Checklist not found");
    }
    if (checklist.workspaceId !== args.workspaceId) {
      throw createError("PERMISSION_DENIED", "Checklist does not belong to workspace");
    }
    const visitorId = await resolveChecklistVisitor(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const progress = await ctx.db
      .query("checklistProgress")
      .withIndex("by_visitor_checklist", (q) =>
        q.eq("visitorId", visitorId).eq("checklistId", args.checklistId)
      )
      .first();

    if (!progress) return null;

    const newCompletedTasks = progress.completedTaskIds.filter((id) => id !== args.taskId);

    await ctx.db.patch(progress._id, {
      completedTaskIds: newCompletedTasks,
      completedAt: undefined, // Reset completion if unchecking
    });

    return progress;
  },
});

// Task 3.7: Auto-completion based on events/attributes
export const checkAutoCompletion = internalMutation({
  args: {
    visitorId: v.id("visitors"),
    workspaceId: v.id("workspaces"),
    eventName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const visitor = (await ctx.db.get(args.visitorId)) as Doc<"visitors"> | null;
    if (!visitor) return;

    // Get all active checklists for this workspace
    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", "active")
      )
      .collect();

    for (const checklist of checklists) {
      if (!(await evaluateRule(ctx, checklist.audienceRules ?? checklist.targeting, visitor))) {
        continue;
      }

      // Get or create progress
      const progress = await ctx.db
        .query("checklistProgress")
        .withIndex("by_visitor_checklist", (q) =>
          q.eq("visitorId", args.visitorId).eq("checklistId", checklist._id)
        )
        .first();

      const completedTaskIds = progress?.completedTaskIds || [];
      const newlyCompleted: string[] = [];

      for (const task of checklist.tasks) {
        if (completedTaskIds.includes(task.id)) continue;

        let shouldComplete = false;

        // Check event-based completion
        if (task.completionType === "auto_event" && task.completionEvent && args.eventName) {
          if (task.completionEvent === args.eventName) {
            shouldComplete = true;
          }
        }

        // Check attribute-based completion
        if (isAttributeTaskComplete(task, visitor)) {
          shouldComplete = true;
        }

        if (shouldComplete) {
          newlyCompleted.push(task.id);
        }
      }

      if (newlyCompleted.length > 0) {
        const now = Date.now();
        const allCompletedIds = [...completedTaskIds, ...newlyCompleted];
        const allTasksCompleted = checklist.tasks.every((t) => allCompletedIds.includes(t.id));

        if (!progress) {
          await ctx.db.insert("checklistProgress", {
            visitorId: args.visitorId,
            checklistId: checklist._id,
            completedTaskIds: allCompletedIds,
            startedAt: now,
            completedAt: allTasksCompleted ? now : undefined,
          });
        } else {
          await ctx.db.patch(progress._id, {
            completedTaskIds: allCompletedIds,
            completedAt: allTasksCompleted ? now : undefined,
          });
        }
      }
    }
  },
});

// Get eligible checklists for a visitor (for widget display)
export const getEligible = query({
  args: {
    workspaceId: v.id("workspaces"),
    visitorId: v.optional(v.id("visitors")),
    sessionToken: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const visitorId = await resolveChecklistVisitor(ctx, {
      workspaceId: args.workspaceId,
      visitorId: args.visitorId,
      sessionToken: args.sessionToken,
    });

    const visitor = (await ctx.db.get(visitorId)) as Doc<"visitors"> | null;
    if (!visitor || visitor.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Visitor not found in workspace");
    }

    const limit = clampLimit(args.limit, DEFAULT_ELIGIBLE_LIMIT, MAX_ELIGIBLE_LIMIT);
    // Get all active checklists
    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", "active")
      )
      .order("desc")
      .take(limit);

    const eligible: Array<{
      checklist: (typeof checklists)[0];
      progress: { completedTaskIds: string[]; startedAt?: number; completedAt?: number } | null;
    }> = [];

    for (const checklist of checklists) {
      if (!(await evaluateRule(ctx, checklist.audienceRules ?? checklist.targeting, visitor))) {
        continue;
      }

      // Get progress
      const progress = await ctx.db
        .query("checklistProgress")
        .withIndex("by_visitor_checklist", (q) =>
          q.eq("visitorId", visitorId).eq("checklistId", checklist._id)
        )
        .first();

      // Attribute tasks show as done as soon as the condition holds, even before the scheduled
      // check records them (a checklist activated after the attribute was set).
      const storedIds = progress?.completedTaskIds ?? [];
      const attributeIds = checklist.tasks
        .filter((task) => !storedIds.includes(task.id) && isAttributeTaskComplete(task, visitor))
        .map((task) => task.id);
      const completedTaskIds = [...storedIds, ...attributeIds];

      eligible.push({
        checklist,
        progress:
          progress || completedTaskIds.length > 0
            ? {
                completedTaskIds,
                startedAt: progress?.startedAt,
                completedAt: progress?.completedAt,
              }
            : null,
      });
    }

    return eligible;
  },
});
