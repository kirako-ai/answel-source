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

const MAX_TAGS_PER_CONVERSATION = 20;

export type EnrichedConversationTag = {
  _id: Id<"tags">;
  name: string;
  color?: string;
};

/**
 * What an inbox row shows besides the conversation: its visitor, last message, AI workflow,
 * assignee and tags. Shared by the inbox list and the inbox search (#185, #478).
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

  // Batch fetch conversation tags (bounded per row)
  const conversationTagLinks = await Promise.all(
    conversations.map((conv) =>
      ctx.db
        .query("conversationTags")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conv._id))
        .take(MAX_TAGS_PER_CONVERSATION)
    )
  );
  const uniqueTagIds = [
    ...new Set(conversationTagLinks.flatMap((links) => links.map((link) => link.tagId))),
  ];
  const tagDocs = await Promise.all(uniqueTagIds.map((id) => ctx.db.get(id)));
  const tagMap = new Map(uniqueTagIds.map((id, i) => [id.toString(), tagDocs[i]]));

  const assignees = await loadConversationAssignees(
    ctx,
    conversations.map((conv) => conv.assignedAgentId)
  );

  return conversations.map((conv, index) => {
    const seenTagIds = new Set<string>();
    const tags: EnrichedConversationTag[] = [];
    for (const link of conversationTagLinks[index] ?? []) {
      const tag = tagMap.get(link.tagId.toString());
      if (!tag || tag.workspaceId !== conv.workspaceId) {
        continue;
      }
      const key = tag._id.toString();
      if (seenTagIds.has(key)) {
        continue;
      }
      seenTagIds.add(key);
      tags.push({
        _id: tag._id,
        name: tag.name,
        ...(tag.color ? { color: tag.color } : {}),
      });
    }

    return {
      ...conv,
      visitor: conv.visitorId ? (visitorMap.get(conv.visitorId.toString()) ?? null) : null,
      lastMessage: lastMessageMap.get(conv._id.toString()) ?? null,
      aiWorkflow: normalizeInboxAIWorkflowState(conv),
      assignee: conv.assignedAgentId ? (assignees.get(conv.assignedAgentId) ?? null) : null,
      tags,
    };
  });
}
