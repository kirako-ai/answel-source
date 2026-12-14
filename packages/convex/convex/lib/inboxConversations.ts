import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { loadConversationAssignees } from "./conversationAssignment";

type InboxAIWorkflowState = "none" | "ai_handled" | "handoff";

type InboxAIWorkflowShape = {
  aiWorkflowState?: InboxAIWorkflowState;
  aiHandoffReason?: string;
  aiLastConfidence?: number;
  aiLastResponseAt?: number;
};

export function normalizeInboxAIWorkflowState(conversation: InboxAIWorkflowShape): {
  state: InboxAIWorkflowState;
  handoffReason: string | null;
  confidence: number | null;
  lastResponseAt: number | null;
} {
  return {
    state: conversation.aiWorkflowState ?? "none",
    handoffReason: conversation.aiHandoffReason ?? null,
    confidence: conversation.aiLastConfidence ?? null,
    lastResponseAt: conversation.aiLastResponseAt ?? null,
  };
}

/**
 * What an inbox row shows besides the conversation: its visitor, last message, AI workflow and
 * assignee. Shared by the inbox list and the inbox search (#185).
 */
export async function enrichInboxConversations(
  ctx: QueryCtx,
  conversations: Doc<"conversations">[]
) {
  // Batch fetch visitors
  const visitorIds = [
    ...new Set(conversations.filter((c) => c.visitorId).map((c) => c.visitorId!)),
  ] as Id<"visitors">[];
  const visitorPromises = visitorIds.map((id) => ctx.db.get(id));
  const visitors = await Promise.all(visitorPromises);
  const visitorMap = new Map(visitorIds.map((id, i) => [id.toString(), visitors[i]]));

  // Batch fetch last messages
  const lastMessagePromises = conversations.map((conv) =>
    ctx.db
      .query("messages")
      .withIndex("by_conversation", (q) => q.eq("conversationId", conv._id))
      .order("desc")
      .first()
  );
  const lastMessages = await Promise.all(lastMessagePromises);
  const lastMessageMap = new Map(
    conversations.map((conv, i) => [conv._id.toString(), lastMessages[i]])
  );

  const assignees = await loadConversationAssignees(
    ctx,
    conversations.map((conv) => conv.assignedAgentId)
  );

  return conversations.map((conv) => ({
    ...conv,
    visitor: conv.visitorId ? (visitorMap.get(conv.visitorId.toString()) ?? null) : null,
    lastMessage: lastMessageMap.get(conv._id.toString()) ?? null,
    aiWorkflow: normalizeInboxAIWorkflowState(conv),
    assignee: conv.assignedAgentId ? (assignees.get(conv.assignedAgentId) ?? null) : null,
  }));
}
