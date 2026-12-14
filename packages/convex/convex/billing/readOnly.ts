import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { getEffectiveWorkspaceAccess } from "./access";

/** For actions: whether the workspace is read-only, so nothing is sent on its behalf (#112). */
export const isWorkspaceReadOnly = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<boolean> => {
    const { access } = await getEffectiveWorkspaceAccess(ctx, args.workspaceId);
    return access === "read_only";
  },
});
