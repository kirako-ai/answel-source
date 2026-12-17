import { StyleSheet } from "react-native";
import { FONT_SIZES, RADII, SPACING } from "../../theme/tokens";

// Layout only: colours come from the theme (useMessengerSettings) at render time.
export const messengerStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  listContainer: {
    flex: 1,
  },
  detailContainer: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.xxxl,
  },
  emptyText: {
    fontSize: FONT_SIZES.small,
    textAlign: "center",
  },
  listContent: {
    padding: SPACING.xl,
  },
  conversationItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.ml,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 11,
  },
  conversationContent: {
    flex: 1,
    minWidth: 0,
  },
  conversationTitle: {
    fontSize: 13.5,
    fontWeight: "500",
    marginBottom: SPACING.xxs,
  },
  conversationMessage: {
    fontSize: FONT_SIZES.small,
  },
  conversationMeta: {
    alignItems: "flex-end",
    gap: SPACING.sm,
  },
  unreadBadge: {
    borderRadius: RADII.pill,
    minWidth: 18,
    height: 18,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 5,
  },
  messageList: {
    flex: 1,
  },
  messageListContent: {
    padding: SPACING.xl,
    gap: SPACING.ml,
  },
  messageRow: {
    maxWidth: "84%",
    gap: SPACING.xs,
  },
  userMessageRow: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  agentMessageRow: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  messageMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  messageBubble: {
    paddingVertical: 9,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.bubble,
  },
  userMessage: {
    borderBottomRightRadius: RADII.bubbleTail,
  },
  agentMessage: {
    borderWidth: 1,
    borderBottomLeftRadius: RADII.bubbleTail,
  },
  messageText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  loadingText: {
    textAlign: "center",
    fontSize: FONT_SIZES.small,
    marginTop: 20,
  },
  emailCaptureContainer: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderRadius: RADII.card,
    gap: SPACING.md,
  },
  emailCaptureText: {
    fontSize: FONT_SIZES.small,
  },
  emailCaptureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
  },
  emailInput: {
    flex: 1,
    height: 36,
    borderWidth: 1,
    borderRadius: RADII.input,
    paddingHorizontal: SPACING.lg,
    fontSize: FONT_SIZES.small,
  },
  composer: {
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
});
