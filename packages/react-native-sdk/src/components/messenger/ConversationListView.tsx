import React from "react";
import { View, Text, TouchableOpacity, FlatList } from "react-native";
import type { Id } from "@answel/convex/dataModel";
import type { AnswelTheme } from "../../hooks/useMessengerSettings";
import { FONTS, RADII } from "../../theme/tokens";
import { Icon } from "../icons";
import { EmptyState, Label, PillButton } from "../ui";
import { messengerStyles } from "./styles";

interface ConversationListItem {
  _id: Id<"conversations">;
  createdAt: number;
  lastMessageAt?: number;
  unreadByVisitor?: number;
  lastMessage?: {
    content?: string;
  } | null;
}

interface ConversationListViewProps {
  conversations: ConversationListItem[];
  isLoading: boolean;
  onSelectConversation: (conversationId: Id<"conversations">) => void;
  onStartConversation: () => Promise<void>;
  formatConversationTimestamp: (timestamp: number) => string;
  primaryColor: string;
  theme: AnswelTheme;
}

export function ConversationListView({
  conversations,
  isLoading,
  onSelectConversation,
  onStartConversation,
  formatConversationTimestamp,
  theme,
}: ConversationListViewProps) {
  if (isLoading) {
    return (
      <View style={messengerStyles.emptyContainer}>
        <Text style={[messengerStyles.emptyText, { color: theme.textMuted }]}>Loading...</Text>
      </View>
    );
  }

  if (conversations.length === 0) {
    return (
      <EmptyState
        theme={theme}
        icon="messages"
        title="No conversations yet"
        description="Start a new conversation to get help"
      >
        <PillButton
          title="Start a conversation"
          theme={theme}
          onPress={onStartConversation}
          icon="arrow-right"
          style={{ marginTop: 8 }}
        />
      </EmptyState>
    );
  }

  const lastIndex = conversations.length - 1;

  return (
    <FlatList
      data={conversations}
      keyExtractor={(item) => item._id}
      contentContainerStyle={messengerStyles.listContent}
      ListHeaderComponent={
        <PillButton
          title="New Conversation"
          theme={theme}
          onPress={onStartConversation}
          icon="arrow-right"
          block
          style={{ marginBottom: 12 }}
        />
      }
      renderItem={({ item, index }) => {
        const unread = item.unreadByVisitor ?? 0;
        return (
          <TouchableOpacity
            style={[
              messengerStyles.conversationItem,
              {
                backgroundColor: theme.cardColor,
                borderColor: theme.borderColor,
                borderLeftWidth: 1,
                borderRightWidth: 1,
                borderTopWidth: 1,
              },
              index === 0 && {
                borderTopLeftRadius: RADII.card,
                borderTopRightRadius: RADII.card,
              },
              index === lastIndex && {
                borderBottomWidth: 1,
                borderBottomLeftRadius: RADII.card,
                borderBottomRightRadius: RADII.card,
              },
            ]}
            onPress={() => onSelectConversation(item._id)}
          >
            <View style={messengerStyles.conversationContent}>
              <Text
                style={[messengerStyles.conversationTitle, { color: theme.textColor }]}
                numberOfLines={1}
              >
                Conversation
              </Text>
              <Text
                style={[messengerStyles.conversationMessage, { color: theme.textMuted }]}
                numberOfLines={1}
              >
                {item.lastMessage?.content || "No messages yet"}
              </Text>
            </View>
            <View style={messengerStyles.conversationMeta}>
              <Label theme={theme}>
                {item.lastMessageAt
                  ? formatConversationTimestamp(item.lastMessageAt)
                  : formatConversationTimestamp(item.createdAt)}
              </Label>
              {unread > 0 && (
                <View style={[messengerStyles.unreadBadge, { backgroundColor: theme.primaryColor }]}>
                  <Text
                    style={{
                      color: theme.textOnPrimary,
                      fontFamily: FONTS.mono,
                      fontSize: 10,
                      fontWeight: "600",
                    }}
                  >
                    {unread}
                  </Text>
                </View>
              )}
            </View>
            <Icon name="chevron-right" color={theme.textMuted} size={16} />
          </TouchableOpacity>
        );
      }}
    />
  );
}
