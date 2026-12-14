import type { Id } from "@answel/convex/dataModel";
import { makeFunctionReference } from "convex/server";
import { useMobileQuery } from "../../lib/convex/hooks";
import { toInboxAssigneeFilter } from "../../utils/assignee";
import type { MobileInboxSearchArgs } from "../../utils/inboxSearch";
import type {
  MobileAssigneeView,
  MobileConversationStatus,
  MobileInboxPageResult,
  MobileInboxSearchResult,
  MobileTag,
  MobileWorkspaceMemberRecord,
} from "./types";

type VisitorArgs = {
  visitorId: Id<"visitors">;
};

type InboxArgs = {
  workspaceId: Id<"workspaces">;
  status?: MobileConversationStatus;
  assignee?: "me" | "unassigned";
};

const VISITOR_IS_ONLINE_QUERY_REF = makeFunctionReference<"query", VisitorArgs, boolean>(
  "visitors:isOnline"
);
const INBOX_LIST_QUERY_REF = makeFunctionReference<"query", InboxArgs, MobileInboxPageResult>(
  "conversations:listForInbox"
);
const INBOX_SEARCH_QUERY_REF = makeFunctionReference<
  "query",
  MobileInboxSearchArgs,
  MobileInboxSearchResult
>("inboxSearch:search");
const TAGS_LIST_QUERY_REF = makeFunctionReference<
  "query",
  { workspaceId: Id<"workspaces"> },
  MobileTag[]
>("tags:list");
const WORKSPACE_MEMBERS_QUERY_REF = makeFunctionReference<
  "query",
  { workspaceId: Id<"workspaces"> },
  MobileWorkspaceMemberRecord[]
>("workspaceMembers:listByWorkspace");

type UseInboxConvexOptions = {
  workspaceId?: Id<"workspaces"> | null;
  status?: MobileConversationStatus;
  assigneeView?: MobileAssigneeView;
  // Inbox search (#185): when set, the search replaces the list
  searchArgs?: MobileInboxSearchArgs | null;
};

export function useInboxConvex({
  workspaceId,
  status,
  assigneeView = "all",
  searchArgs = null,
}: UseInboxConvexOptions) {
  const assignee = toInboxAssigneeFilter(assigneeView);
  const inboxArgs =
    workspaceId && !searchArgs
      ? {
          workspaceId,
          ...(status ? { status } : {}),
          ...(assignee ? { assignee } : {}),
        }
      : "skip";

  return {
    inboxPage: useMobileQuery(INBOX_LIST_QUERY_REF, inboxArgs),
    searchResult: useMobileQuery(INBOX_SEARCH_QUERY_REF, searchArgs ?? "skip"),
    tags: useMobileQuery(TAGS_LIST_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
    members: useMobileQuery(WORKSPACE_MEMBERS_QUERY_REF, workspaceId ? { workspaceId } : "skip"),
  };
}

export function useVisitorPresenceConvex(visitorId?: string | Id<"visitors"> | null) {
  const resolvedVisitorId = visitorId ? (visitorId as Id<"visitors">) : null;

  return {
    isOnline: useMobileQuery(
      VISITOR_IS_ONLINE_QUERY_REF,
      resolvedVisitorId ? { visitorId: resolvedVisitorId } : "skip"
    ),
  };
}
