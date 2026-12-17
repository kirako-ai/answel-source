import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { ticketCommentTextForVisitor, ticketSubjectForVisitor } from "@answel/types";
import {
  useTicket,
  type TicketCommentRecord,
  type TicketId,
  type TicketStatus,
} from "../hooks/useTickets";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { useTicketLanguage } from "../hooks/useTicketLanguage";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { Icon } from "./icons";
import { Badge, Card, Label, ticketStatusColor } from "./ui";

interface AnswelTicketDetailProps {
  ticketId: TicketId;
  onBack?: () => void;
  style?: object;
}

const STATUS_LABELS: Record<TicketStatus, string> = {
  submitted: "Submitted",
  in_progress: "In Progress",
  waiting_on_customer: "Waiting on You",
  resolved: "Resolved",
};

function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleString();
}

function commentAuthorLabel(authorType: TicketCommentRecord["authorType"]): string {
  if (authorType === "visitor") return "You";
  if (authorType === "system") return "System";
  return "Support";
}

export function AnswelTicketDetail({ ticketId, onBack, style }: AnswelTicketDetailProps) {
  const { theme } = useMessengerSettings();
  const language = useTicketLanguage();
  const { ticket, comments, isLoading, addComment } = useTicket(ticketId);
  const [newComment, setNewComment] = useState("");
  const [isSending, setIsSending] = useState(false);
  const typedComments = comments as TicketCommentRecord[];

  const handleSendComment = async () => {
    if (!newComment.trim() || isSending) return;

    setIsSending(true);
    try {
      await addComment(newComment.trim());
      setNewComment("");
    } catch (error) {
      console.error("[AnswelTicketDetail] Failed to send comment:", error);
    } finally {
      setIsSending(false);
    }
  };

  if (isLoading || !ticket) {
    return (
      <View
        style={[styles.container, styles.centered, { backgroundColor: theme.surfaceColor }, style]}
      >
        <ActivityIndicator size="small" color={theme.textMuted} />
      </View>
    );
  }

  const isResolved = ticket.status === "resolved";

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.surfaceColor }, style]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      {onBack && (
        <TouchableOpacity
          style={styles.backButton}
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Icon name="chevron-left" color={theme.textMuted} size={16} />
          <Text style={[styles.backButtonText, { color: theme.textMuted }]}>Back</Text>
        </TouchableOpacity>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Badge
            label={STATUS_LABELS[ticket.status]}
            color={ticketStatusColor(theme, ticket.status)}
            dot
          />
          <Text style={[styles.subject, { color: theme.textColor }]}>
            {ticketSubjectForVisitor(ticket, language)}
          </Text>
        </View>

        {ticket.description && (
          <Card theme={theme} style={styles.section}>
            <Label theme={theme}>Description</Label>
            <Text style={[styles.description, { color: theme.textColor }]}>
              {ticket.description}
            </Text>
          </Card>
        )}

        <Card theme={theme} style={styles.section}>
          <Label theme={theme}>Created {formatDateTime(ticket.createdAt)}</Label>
          <Label theme={theme}>
            Priority {ticket.priority.charAt(0).toUpperCase() + ticket.priority.slice(1)}
          </Label>
        </Card>

        <View style={styles.commentsSection}>
          <Label theme={theme}>Comments ({typedComments.length})</Label>

          {typedComments.length === 0 ? (
            <Text style={[styles.noComments, { color: theme.textMuted }]}>No comments yet</Text>
          ) : (
            typedComments.map((comment) => {
              const isVisitor = comment.authorType === "visitor";
              return (
                <View
                  key={comment._id}
                  style={[styles.commentRow, isVisitor ? styles.visitorRow : styles.agentRow]}
                >
                  <Label theme={theme}>
                    {commentAuthorLabel(comment.authorType)} · {formatDateTime(comment.createdAt)}
                  </Label>
                  <View
                    style={[
                      styles.commentBubble,
                      isVisitor
                        ? [styles.visitorComment, { backgroundColor: theme.primaryColor }]
                        : [
                            styles.agentComment,
                            { backgroundColor: theme.mutedColor, borderColor: theme.borderColor },
                          ],
                    ]}
                  >
                    <Text
                      style={[
                        styles.commentContent,
                        { color: isVisitor ? theme.textOnPrimary : theme.textColor },
                      ]}
                    >
                      {ticketCommentTextForVisitor(comment, language)}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {!isResolved && (
        <View
          style={[
            styles.inputContainer,
            { borderColor: theme.borderStrongColor, backgroundColor: theme.cardColor },
          ]}
        >
          <TextInput
            style={[styles.input, { color: theme.textColor }]}
            value={newComment}
            onChangeText={setNewComment}
            placeholder="Add a comment..."
            placeholderTextColor={theme.textMuted}
            multiline
            maxLength={2000}
          />
          <TouchableOpacity
            style={[
              styles.sendButton,
              { backgroundColor: theme.primaryColor },
              (!newComment.trim() || isSending) && styles.sendButtonDisabled,
            ]}
            onPress={handleSendComment}
            disabled={!newComment.trim() || isSending}
            accessibilityRole="button"
            accessibilityLabel="Send"
          >
            {isSending ? (
              <ActivityIndicator size="small" color={theme.textOnPrimary} />
            ) : (
              <Icon name="arrow-up" color={theme.textOnPrimary} size={16} />
            )}
          </TouchableOpacity>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    justifyContent: "center",
    alignItems: "center",
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xs,
  },
  backButtonText: {
    fontSize: FONT_SIZES.small,
    fontWeight: "500",
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  header: {
    gap: SPACING.ml,
    marginBottom: SPACING.xs,
  },
  subject: {
    fontSize: FONT_SIZES.title,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  section: {
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  description: {
    fontSize: FONT_SIZES.body,
    lineHeight: 21,
  },
  commentsSection: {
    gap: SPACING.ml,
    marginTop: SPACING.xs,
  },
  noComments: {
    fontSize: FONT_SIZES.small,
  },
  commentRow: {
    maxWidth: "84%",
    gap: SPACING.xs,
  },
  visitorRow: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  agentRow: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  commentBubble: {
    paddingVertical: 9,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.bubble,
  },
  visitorComment: {
    borderBottomRightRadius: RADII.bubbleTail,
  },
  agentComment: {
    borderWidth: 1,
    borderBottomLeftRadius: RADII.bubbleTail,
  },
  commentContent: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: SPACING.md,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
    marginTop: SPACING.xs,
    paddingLeft: SPACING.lg,
    paddingRight: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderWidth: 1,
    borderRadius: 14,
  },
  input: {
    flex: 1,
    fontSize: 13.5,
    paddingTop: 7,
    paddingBottom: 7,
    maxHeight: 100,
  },
  sendButton: {
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  sendButtonDisabled: {
    opacity: 0.5,
  },
});
