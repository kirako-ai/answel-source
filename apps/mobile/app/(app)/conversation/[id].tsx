import { useState, useEffect, useRef } from "react";
import {
  View,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { Text, TextInput } from "../../../src/components/Themed";
import { createUseStyles, useTheme } from "../../../src/theme";
import { useLocalSearchParams } from "expo-router";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useConversationConvex } from "../../../src/hooks/convex/useConversationConvex";
import type {
  MobileConversationMessage as Message,
  MobileConversationNote as Note,
} from "../../../src/hooks/convex/types";
import { MessageText } from "../../../src/components";
import { getAssigneeName } from "../../../src/utils/assignee";
import { buildThreadItems, getNoteSegments, type ThreadItem } from "../../../src/utils/threadItems";

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ConversationScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const [inputText, setInputText] = useState("");
  const flatListRef = useRef<FlatList<ThreadItem<Message, Note>>>(null);
  const {
    resolvedConversationId,
    conversation,
    visitor,
    messages,
    notes,
    sendMessage,
    updateConversationStatus: updateStatus,
    markConversationRead: markAsRead,
    assignConversation,
  } = useConversationConvex(id);

  // Mark conversation as read when viewing
  useEffect(() => {
    if (resolvedConversationId && conversation) {
      markAsRead({ id: resolvedConversationId, readerType: "agent" }).catch(console.error);
    }
  }, [conversation, markAsRead, resolvedConversationId]);

  useEffect(() => {
    if ((messages && messages.length > 0) || (notes && notes.length > 0)) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages, notes]);

  const handleSend = async () => {
    if (!inputText.trim() || !resolvedConversationId || !user) return;

    const content = inputText.trim();
    setInputText("");

    try {
      await sendMessage({
        conversationId: resolvedConversationId,
        senderId: user._id,
        senderType: "agent",
        content,
      });
    } catch (error) {
      console.error("Failed to send message:", error);
      setInputText(content);
    }
  };

  const handleStatusChange = async (status: "open" | "closed" | "snoozed") => {
    if (!resolvedConversationId) return;
    try {
      await updateStatus({
        id: resolvedConversationId,
        status,
      });
    } catch (error) {
      console.error("Failed to update status:", error);
    }
  };

  const handleAssign = async (agentId: Id<"users"> | null) => {
    if (!resolvedConversationId) return;
    try {
      await assignConversation({ id: resolvedConversationId, agentId });
    } catch (error) {
      console.error("Failed to assign conversation:", error);
    }
  };

  const threadItems = buildThreadItems(
    messages as Message[] | undefined,
    notes as Note[] | undefined
  );

  // An internal note, with the teammates it mentions highlighted (#187)
  const renderNote = (note: Note) => (
    <View style={styles.noteBubble}>
      <Text style={styles.noteHeader}>Internal note · {note.authorName}</Text>
      <Text style={styles.noteText}>
        {getNoteSegments(note).map((segment, index) =>
          segment.type === "mention" ? (
            <Text
              key={index}
              style={[
                styles.mentionChip,
                segment.userId === user?._id ? styles.mentionChipMe : null,
              ]}
            >
              {segment.text}
            </Text>
          ) : (
            <Text key={index}>{segment.text}</Text>
          )
        )}
      </Text>
      <Text style={styles.messageTime}>{formatTime(note.createdAt)}</Text>
    </View>
  );

  const renderThreadItem = ({ item }: { item: ThreadItem<Message, Note> }) =>
    item.kind === "note" ? renderNote(item.note) : renderMessage({ item: item.message });

  const renderMessage = ({ item }: { item: Message }) => {
    const isAgent = item.senderType === "agent" || item.senderType === "bot";

    return (
      <View style={[styles.messageBubble, isAgent ? styles.agentMessage : styles.visitorMessage]}>
        <MessageText
          message={item}
          textStyle={[
            styles.messageText,
            isAgent ? styles.agentMessageText : styles.visitorMessageText,
          ]}
          noteStyle={isAgent ? styles.agentMessageNote : styles.visitorMessageNote}
        />
        <Text style={styles.messageTime}>{formatTime(item.createdAt)}</Text>
      </View>
    );
  };

  if (!conversation) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
      </View>
    );
  }

  const visitorName = visitor?.name || visitor?.email || visitor?.readableId || "Anonymous Contact";
  const assignee = conversation.assignee ?? null;
  const isAssignedToMe = Boolean(user && assignee?._id === user._id);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={100}
    >
      <View style={styles.visitorInfo}>
        <View style={styles.visitorHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{visitorName.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.visitorDetails}>
            <Text style={styles.visitorName}>{visitorName}</Text>
            {visitor?.email && visitor.name && (
              <Text style={styles.visitorEmail}>{visitor.email}</Text>
            )}
            {visitor?.location && (
              <Text style={styles.visitorLocation}>
                {[visitor.location.city, visitor.location.country].filter(Boolean).join(", ")}
              </Text>
            )}
            {visitor?.device && (
              <Text style={styles.visitorDevice}>
                {visitor.device.browser} on {visitor.device.os}
              </Text>
            )}
          </View>
        </View>
        <View style={styles.assigneeRow}>
          <Text style={styles.assigneeText} numberOfLines={1}>
            {assignee
              ? `Assigned to ${isAssignedToMe ? "you" : getAssigneeName(assignee)}`
              : "Unassigned"}
          </Text>
          {user && !isAssignedToMe ? (
            <TouchableOpacity style={styles.assigneeAction} onPress={() => handleAssign(user._id)}>
              <Text style={styles.assigneeActionText}>Assign to me</Text>
            </TouchableOpacity>
          ) : null}
          {assignee ? (
            <TouchableOpacity style={styles.assigneeAction} onPress={() => handleAssign(null)}>
              <Text style={styles.assigneeActionText}>Unassign</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={styles.statusActions}>
          {(["open", "closed", "snoozed"] as const).map((status) => (
            <TouchableOpacity
              key={status}
              style={[
                styles.statusButton,
                conversation.status === status && styles.statusButtonActive,
              ]}
              onPress={() => handleStatusChange(status)}
            >
              <Text
                style={[
                  styles.statusButtonText,
                  conversation.status === status && styles.statusButtonTextActive,
                ]}
              >
                {status.charAt(0).toUpperCase() + status.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={threadItems}
        renderItem={renderThreadItem}
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.messageList}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd()}
      />

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={inputText}
          onChangeText={setInputText}
          placeholder="Type a message..."
          multiline
          maxLength={2000}
        />
        <TouchableOpacity
          style={[styles.sendButton, !inputText.trim() && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={!inputText.trim()}
        >
          <Text style={styles.sendButtonText}>Send</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// Thread of the identity: contact on the left on surface 2, team on the right in a bordered bubble,
// internal notes dotted, composer as a bordered block, send in accent (the only accent action).
const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: t.colors.bg,
  },
  visitorInfo: {
    backgroundColor: t.colors.bg,
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  visitorHeader: {
    flexDirection: "row",
    marginBottom: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  avatarText: {
    color: t.colors.text,
    fontSize: 18,
    fontWeight: "600",
  },
  visitorDetails: {
    flex: 1,
  },
  visitorName: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 2,
  },
  visitorEmail: {
    fontSize: 14,
    color: t.colors.textMuted,
    marginBottom: 2,
  },
  visitorLocation: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    color: t.colors.textMuted,
  },
  visitorDevice: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    color: t.colors.textMuted,
  },
  assigneeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 12,
  },
  assigneeText: {
    flex: 1,
    fontSize: 14,
    color: t.colors.textMuted,
  },
  assigneeAction: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
  },
  assigneeActionText: {
    fontSize: 13,
    color: t.colors.text,
    fontWeight: "500",
  },
  statusActions: {
    flexDirection: "row",
    gap: 8,
  },
  statusButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  statusButtonActive: {
    borderColor: t.colors.text,
    backgroundColor: t.colors.surface2,
  },
  statusButtonText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
    color: t.colors.textMuted,
  },
  statusButtonTextActive: {
    color: t.colors.text,
  },
  messageList: {
    padding: 16,
    flexGrow: 1,
  },
  messageBubble: {
    maxWidth: "80%",
    padding: 12,
    borderRadius: t.radii.card,
    marginBottom: 8,
  },
  visitorMessage: {
    alignSelf: "flex-start",
    backgroundColor: t.colors.surface2,
  },
  agentMessage: {
    alignSelf: "flex-end",
    backgroundColor: t.colors.bg,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
  },
  messageText: {
    fontSize: 16,
  },
  visitorMessageText: {
    color: t.colors.text,
  },
  agentMessageText: {
    color: t.colors.text,
  },
  visitorMessageNote: {
    color: t.colors.textMuted,
  },
  agentMessageNote: {
    color: t.colors.textMuted,
  },
  noteBubble: {
    alignSelf: "stretch",
    padding: 12,
    borderRadius: t.radii.input,
    marginBottom: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: t.colors.borderStrong,
  },
  noteHeader: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.88,
    color: t.colors.textMuted,
    marginBottom: 4,
  },
  noteText: {
    fontSize: 15,
    color: t.colors.textMuted,
  },
  mentionChip: {
    backgroundColor: t.colors.surface2,
    color: t.colors.accent,
    fontWeight: "600",
  },
  mentionChipMe: {
    backgroundColor: t.colors.accent,
    color: t.colors.accentFg,
  },
  messageTime: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    color: t.colors.textMuted,
    marginTop: 4,
    alignSelf: "flex-end",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    margin: 12,
    padding: 8,
    gap: 8,
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    borderRadius: t.radii.card,
  },
  input: {
    flex: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    maxHeight: 100,
    fontSize: 16,
  },
  sendButton: {
    backgroundColor: t.colors.accent,
    borderRadius: t.radii.button,
    paddingHorizontal: 18,
    height: 38,
    justifyContent: "center",
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
  sendButtonText: {
    color: t.colors.accentFg,
    fontWeight: "600",
  },
}));
