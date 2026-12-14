import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { authMutation, authQuery } from "./lib/authWrappers";
import { createError } from "./utils/errors";

type InternalSchedulableRef<
  Args extends Record<string, unknown>,
  Return = unknown,
> = FunctionReference<"action" | "mutation", "internal", Args, Return>;

type GenerateSnippetEmbeddingArgs = {
  workspaceId: Id<"workspaces">;
  contentType: "snippet";
  contentId: Id<"snippets">;
  title: string;
  content: string;
};

const GENERATE_SNIPPET_EMBEDDINGS_REF = makeFunctionReference<
  "action",
  GenerateSnippetEmbeddingArgs,
  unknown
>("embeddings:generateInternal") as unknown as InternalSchedulableRef<GenerateSnippetEmbeddingArgs>;

function getShallowRunAfter(ctx: { scheduler: { runAfter: unknown } }) {
  return ctx.scheduler.runAfter as <Args extends Record<string, unknown>, Return = unknown>(
    delayMs: number,
    functionRef: InternalSchedulableRef<Args, Return>,
    args: Args
  ) => Promise<unknown>;
}

export const create = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    content: v.string(),
    shortcut: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
  },
  permission: "snippets.manage",
  handler: async (ctx, args) => {
    if (args.createdBy && args.createdBy !== ctx.user._id) {
      throw createError("PERMISSION_DENIED", "Cannot create snippet on behalf of another user");
    }

    return await createSnippet(ctx, args.workspaceId, {
      name: args.name,
      content: args.content,
      shortcut: args.shortcut,
      createdBy: args.createdBy,
    });
  },
});

export const update = authMutation({
  args: {
    id: v.id("snippets"),
    name: v.optional(v.string()),
    content: v.optional(v.string()),
    shortcut: v.optional(v.string()),
    folderId: v.optional(v.id("contentFolders")),
  },
  permission: "snippets.manage",
  resolveWorkspaceId: async (ctx, args) => {
    const snippet = await ctx.db.get(args.id);
    return snippet?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const snippet = await ctx.db.get(args.id);
    if (!snippet) {
      throw createError("NOT_FOUND", "Snippet not found");
    }

    await updateSnippet(ctx, snippet, args);
    return args.id;
  },
});

export const remove = authMutation({
  args: {
    id: v.id("snippets"),
  },
  permission: "snippets.manage",
  resolveWorkspaceId: async (ctx, args) => {
    const snippet = await ctx.db.get(args.id);
    return snippet?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    const snippet = await ctx.db.get(args.id);
    if (!snippet) {
      throw createError("NOT_FOUND", "Snippet not found");
    }

    await ctx.db.delete(args.id);
    return { success: true };
  },
});

export const get = authQuery({
  args: {
    id: v.id("snippets"),
  },
  permission: "snippets.manage",
  resolveWorkspaceId: async (ctx, args) => {
    const snippet = await ctx.db.get(args.id);
    return snippet?.workspaceId ?? null;
  },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const list = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
  },
  permission: "snippets.manage",
  // A member without the permission gets an empty list, not an error (#317).
  deniedResult: [],
  handler: async (ctx, args) => {
    const snippets = await ctx.db
      .query("snippets")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    return snippets.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const search = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
  },
  permission: "snippets.manage",
  handler: async (ctx, args) => {
    const searchTerm = args.query.toLowerCase();

    const snippets = await ctx.db
      .query("snippets")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    return snippets
      .filter(
        (snippet) =>
          snippet.name.toLowerCase().includes(searchTerm) ||
          (snippet.shortcut && snippet.shortcut.toLowerCase().includes(searchTerm)) ||
          snippet.content.toLowerCase().includes(searchTerm)
      )
      .slice(0, 20);
  },
});

export const getByShortcut = authQuery({
  args: {
    workspaceId: v.id("workspaces"),
    shortcut: v.string(),
  },
  permission: "snippets.manage",
  handler: async (ctx, args) => {
    return await ctx.db
      .query("snippets")
      .withIndex("by_shortcut", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("shortcut", args.shortcut)
      )
      .first();
  },
});

// Shared by the mutations above and the public API (#33). The caller checks the permission.

export async function createSnippet(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  input: { name: string; content: string; shortcut?: string; createdBy?: Id<"users"> }
): Promise<Id<"snippets">> {
  const now = Date.now();

  if (input.shortcut) {
    const existing = await ctx.db
      .query("snippets")
      .withIndex("by_shortcut", (q) =>
        q.eq("workspaceId", workspaceId).eq("shortcut", input.shortcut)
      )
      .first();
    if (existing) {
      throw createError("ALREADY_EXISTS", "Shortcut already exists");
    }
  }

  const snippetId = await ctx.db.insert("snippets", {
    workspaceId,
    name: input.name,
    content: input.content,
    shortcut: input.shortcut,
    createdAt: now,
    updatedAt: now,
    createdBy: input.createdBy,
  });

  const runAfter = getShallowRunAfter(ctx);
  await runAfter(0, GENERATE_SNIPPET_EMBEDDINGS_REF, {
    workspaceId,
    contentType: "snippet",
    contentId: snippetId,
    title: input.name,
    content: input.content,
  });

  return snippetId;
}

export async function updateSnippet(
  ctx: MutationCtx,
  snippet: Doc<"snippets">,
  input: {
    name?: string;
    content?: string;
    shortcut?: string;
    folderId?: Id<"contentFolders">;
  }
): Promise<void> {
  if (input.shortcut !== undefined && input.shortcut !== snippet.shortcut) {
    const existing = await ctx.db
      .query("snippets")
      .withIndex("by_shortcut", (q) =>
        q.eq("workspaceId", snippet.workspaceId).eq("shortcut", input.shortcut)
      )
      .first();
    if (existing && existing._id !== snippet._id) {
      throw createError("ALREADY_EXISTS", "Shortcut already exists");
    }
  }

  const updates: {
    name?: string;
    content?: string;
    shortcut?: string;
    folderId?: Id<"contentFolders">;
    updatedAt: number;
  } = {
    updatedAt: Date.now(),
  };

  if (input.name !== undefined) {
    updates.name = input.name;
  }
  if (input.content !== undefined) {
    updates.content = input.content;
  }
  if (input.shortcut !== undefined) {
    updates.shortcut = input.shortcut;
  }
  if (input.folderId !== undefined) {
    updates.folderId = undefined;
  }

  await ctx.db.patch(snippet._id, updates);

  if (input.name !== undefined || input.content !== undefined) {
    const runAfter = getShallowRunAfter(ctx);
    await runAfter(0, GENERATE_SNIPPET_EMBEDDINGS_REF, {
      workspaceId: snippet.workspaceId,
      contentType: "snippet",
      contentId: snippet._id,
      title: input.name ?? snippet.name,
      content: input.content ?? snippet.content,
    });
  }
}
