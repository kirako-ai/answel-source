// Workspace, key and members (#33).

import { z } from "zod";
import { getEffectiveWorkspaceAccess } from "../../billing/access";
import { getHelpCenterDefaultLanguage } from "../../lib/helpCenterLanguages";
import { notFound } from "../errors";
import { idParam, listOf, paginate, paginationQuery, readRoute, toIso, toIsoRequired } from "../route";
import { serializeMember } from "../serializers";

export const workspaceRoutes = [
  readRoute({
    operationId: "getMe",
    method: "GET",
    path: "/v1/me",
    tag: "Workspace",
    summary: "The workspace and key of the request",
    description:
      "First call of an agent: which workspace the key opens, what it may do, whether the workspace is read-only, and who signs replies by default.",
    input: {},
    response: "Me",
    handler: async (ctx, api) => {
      const workspace = await ctx.db.get(api.workspaceId);
      const key = await ctx.db.get(api.keyId);
      if (!workspace || !key) {
        throw notFound("Workspace");
      }
      const { access, subscription } = await getEffectiveWorkspaceAccess(ctx, api.workspaceId);
      const author = await ctx.db.get(api.actorId);
      const membership = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", api.actorId).eq("workspaceId", api.workspaceId)
        )
        .first();
      return {
        object: "me",
        workspace: {
          object: "workspace",
          id: workspace._id,
          name: workspace.name,
          createdAt: toIsoRequired(workspace.createdAt),
          access,
          subscriptionStatus: subscription?.status ?? null,
          trialEndsAt: subscription?.status === "trialing" ? toIso(subscription.trialEndsAt) : null,
          helpCenterDefaultLanguage: getHelpCenterDefaultLanguage(workspace),
        },
        apiKey: {
          object: "api_key",
          id: key._id,
          name: key.name,
          prefix: key.prefix,
          // What the key may do now: an OAuth authorization can fall back to read (#270)
          scope: api.scope,
          createdAt: toIsoRequired(key.createdAt),
        },
        defaultAuthor: author ? serializeMember(author, membership) : null,
      };
    },
  }),

  readRoute({
    operationId: "listMembers",
    method: "GET",
    path: "/v1/members",
    tag: "Workspace",
    summary: "List the members of the workspace",
    description: "Members are who conversations and tickets are assigned to, and who signs replies.",
    input: { query: z.object(paginationQuery).strict() },
    response: "MemberList",
    handler: async (ctx, api, input) => {
      const { page, nextCursor } = await paginate(
        ctx.db
          .query("workspaceMembers")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", api.workspaceId))
          .order("desc"),
        input.query
      );
      const members = [];
      for (const membership of page) {
        const user = await ctx.db.get(membership.userId);
        if (user) {
          members.push(serializeMember(user, membership));
        }
      }
      return listOf(members, nextCursor);
    },
  }),

  readRoute({
    operationId: "getMember",
    method: "GET",
    path: "/v1/members/{memberId}",
    tag: "Workspace",
    summary: "Get a member",
    input: { path: z.object({ memberId: idParam("Id of the member.") }) },
    response: "Member",
    handler: async (ctx, api, input) => {
      const userId = ctx.db.normalizeId("users", input.path.memberId);
      const membership = userId
        ? await ctx.db
            .query("workspaceMembers")
            .withIndex("by_user_workspace", (q) =>
              q.eq("userId", userId).eq("workspaceId", api.workspaceId)
            )
            .first()
        : null;
      const user = userId && membership ? await ctx.db.get(userId) : null;
      if (!user) {
        throw notFound("Member");
      }
      return serializeMember(user, membership);
    },
  }),
];
