// Tags (#33), to classify conversations.

import { z } from "zod";
import { createTag, removeTag, updateTag } from "../../tags";
import { idParam, listOf, loadOwned, paginate, paginationQuery, readRoute, writeRoute } from "../route";
import { serializeTag } from "../serializers";

const tagIdPath = z.object({ tagId: idParam("Id of the tag.") });
const tagName = z.string().trim().min(1).max(100);
const tagColor = z.string().trim().min(1).max(50).describe("A CSS color, for example #4f46e5.");

export const tagRoutes = [
  readRoute({
    operationId: "listTags",
    method: "GET",
    path: "/v1/tags",
    tag: "Tags",
    summary: "List tags",
    input: { query: z.object(paginationQuery).strict() },
    response: "TagList",
    handler: async (ctx, api, input) => {
      const { page, nextCursor } = await paginate(
        ctx.db.query("tags").withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId)),
        input.query
      );
      return listOf(page.map(serializeTag), nextCursor);
    },
  }),

  readRoute({
    operationId: "getTag",
    method: "GET",
    path: "/v1/tags/{tagId}",
    tag: "Tags",
    summary: "Get a tag",
    input: { path: tagIdPath },
    response: "Tag",
    handler: async (ctx, api, input) =>
      serializeTag(await loadOwned(ctx, api, "tags", input.path.tagId, "Tag")),
  }),

  writeRoute({
    operationId: "createTag",
    method: "POST",
    path: "/v1/tags",
    tag: "Tags",
    summary: "Create a tag",
    description: "Names are unique in a workspace (409 otherwise).",
    input: { body: z.object({ name: tagName, color: tagColor.optional() }).strict() },
    response: "Tag",
    successStatus: 201,
    idempotent: true,
    handler: async (ctx, api, input) => {
      const tagId = await createTag(ctx, api.workspaceId, input.body);
      return serializeTag((await ctx.db.get(tagId))!);
    },
  }),

  writeRoute({
    operationId: "updateTag",
    method: "PATCH",
    path: "/v1/tags/{tagId}",
    tag: "Tags",
    summary: "Rename or recolor a tag",
    input: {
      path: tagIdPath,
      body: z.object({ name: tagName.optional(), color: tagColor.optional() }).strict(),
    },
    response: "Tag",
    handler: async (ctx, api, input) => {
      const tag = await loadOwned(ctx, api, "tags", input.path.tagId, "Tag");
      await updateTag(ctx, tag, input.body);
      return serializeTag((await ctx.db.get(tag._id))!);
    },
  }),

  writeRoute({
    operationId: "deleteTag",
    method: "DELETE",
    path: "/v1/tags/{tagId}",
    tag: "Tags",
    summary: "Delete a tag",
    description: "Also takes it off every conversation and deletes the auto-tag rules that apply it.",
    input: { path: tagIdPath },
    response: "DeletedTag",
    handler: async (ctx, api, input) => {
      const tag = await loadOwned(ctx, api, "tags", input.path.tagId, "Tag");
      await removeTag(ctx, tag);
      return { object: "tag", id: tag._id, deleted: true };
    },
  }),
];
