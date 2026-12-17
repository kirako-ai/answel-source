import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Image,
  Linking,
  Dimensions,
} from "react-native";
import {
  useOutboundMessages,
  type OutboundMessageData,
  type ClickAction,
} from "../hooks/useOutboundMessages";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { FONT_SIZES, RADII, SCRIM, SPACING } from "../theme/tokens";
import { IconButton, PillButton } from "./ui";

interface AnswelOutboundProps {
  currentUrl?: string;
  onMessageShown?: (message: OutboundMessageData) => void;
  onMessageDismissed?: (message: OutboundMessageData) => void;
  onButtonClick?: (message: OutboundMessageData, buttonIndex: number) => void;
  onOpenMessenger?: () => void;
  onStartConversation?: (prefillMessage?: string) => void;
  onNavigateTab?: (tabId: string) => void;
  onOpenArticle?: (articleId: string) => void;
  launcherBottomOffset?: number;
}

const { width: SCREEN_WIDTH } = Dimensions.get("window");

// Track which messages are currently visible by their ID
interface VisibleMessages {
  banner: OutboundMessageData | null;
  post: OutboundMessageData | null;
  chat: OutboundMessageData | null;
}

// Stagger delay between showing different message types (in ms)
const STAGGER_DELAY_MS = 100;

export function AnswelOutbound({
  currentUrl = "",
  onMessageShown,
  onMessageDismissed,
  onButtonClick,
  onOpenMessenger,
  onStartConversation,
  onNavigateTab,
  onOpenArticle,
  launcherBottomOffset = 16,
}: AnswelOutboundProps) {
  const { messages, markAsSeen, trackClick, trackDismiss } = useOutboundMessages(currentUrl);
  const { theme } = useMessengerSettings();
  const [visibleMessages, setVisibleMessages] = useState<VisibleMessages>({
    banner: null,
    post: null,
    chat: null,
  });
  const [shownMessageIds, setShownMessageIds] = useState<Set<string>>(new Set());

  // Show all eligible messages simultaneously (staggered by type)
  useEffect(() => {
    if (messages.length === 0) return;

    // Group messages by type and get the first unshown one for each type
    const bannerMessage = messages.find((m) => m.type === "banner" && !shownMessageIds.has(m._id));
    const postMessage = messages.find((m) => m.type === "post" && !shownMessageIds.has(m._id));
    const chatMessage = messages.find((m) => m.type === "chat" && !shownMessageIds.has(m._id));

    const messagesToShow: Array<{ message: OutboundMessageData; delay: number }> = [];
    let delay = 0;

    if (bannerMessage && !visibleMessages.banner) {
      messagesToShow.push({ message: bannerMessage, delay });
      delay += STAGGER_DELAY_MS;
    }
    if (postMessage && !visibleMessages.post) {
      messagesToShow.push({ message: postMessage, delay });
      delay += STAGGER_DELAY_MS;
    }
    if (chatMessage && !visibleMessages.chat) {
      messagesToShow.push({ message: chatMessage, delay });
    }

    // Show each message with staggered timing
    messagesToShow.forEach(({ message, delay: msgDelay }) => {
      const timeoutId = setTimeout(() => {
        showMessage(message);
      }, msgDelay);
      return () => clearTimeout(timeoutId);
    });
  }, [messages, shownMessageIds, visibleMessages]);

  const showMessage = async (message: OutboundMessageData) => {
    setVisibleMessages((prev) => ({
      ...prev,
      [message.type]: message,
    }));
    setShownMessageIds((prev) => new Set(prev).add(message._id));
    await markAsSeen(message._id);
    onMessageShown?.(message);
  };

  const hideMessage = (message: OutboundMessageData) => {
    setVisibleMessages((prev) => ({
      ...prev,
      [message.type]: null,
    }));
  };

  const handleDismiss = async (message: OutboundMessageData) => {
    await trackDismiss(message._id);
    onMessageDismissed?.(message);
    hideMessage(message);
  };

  const executeClickAction = (message: OutboundMessageData, action: ClickAction) => {
    switch (action.type) {
      case "open_messenger":
        hideMessage(message);
        onOpenMessenger?.();
        break;
      case "open_new_conversation":
        hideMessage(message);
        onStartConversation?.(action.prefillMessage);
        break;
      case "open_widget_tab":
        hideMessage(message);
        if (action.tabId) onNavigateTab?.(action.tabId);
        break;
      case "open_help_article":
        hideMessage(message);
        if (action.articleId) onOpenArticle?.(action.articleId as string);
        break;
      case "open_url":
        if (action.url) Linking.openURL(action.url);
        hideMessage(message);
        break;
      case "dismiss":
        handleDismiss(message);
        break;
    }
  };

  const handleClickAction = async (message: OutboundMessageData) => {
    await trackClick(message._id);
    const action: ClickAction = message.content.clickAction || { type: "open_messenger" };
    executeClickAction(message, action);
  };

  const handleButtonPress = async (message: OutboundMessageData, buttonIndex: number) => {
    const button = message.content.buttons?.[buttonIndex];
    if (!button) return;

    await trackClick(message._id, buttonIndex);
    onButtonClick?.(message, buttonIndex);

    if (button.action === "url" && button.url) {
      Linking.openURL(button.url);
    } else if (button.action === "open_new_conversation") {
      onStartConversation?.(button.prefillMessage);
      hideMessage(message);
    } else if (button.action === "open_help_article" && button.articleId) {
      onOpenArticle?.(button.articleId as string);
      hideMessage(message);
    } else if (button.action === "open_widget_tab" && button.tabId) {
      onNavigateTab?.(button.tabId);
      hideMessage(message);
    }

    if (button.action === "dismiss") {
      handleDismiss(message);
    }

    // Open messenger for reply/chat actions
    if (button.action === "reply" || button.action === "chat") {
      hideMessage(message);
      onOpenMessenger?.();
    }
  };

  const { banner, post, chat } = visibleMessages;
  const hasAnyVisible = banner || post || chat;

  if (!hasAnyVisible) {
    return null;
  }

  // Calculate position for chat to not block the launcher button
  const chatBottomPosition = launcherBottomOffset + 70; // 56px launcher + 14px gap

  return (
    <>
      {/* Banner - positioned at top */}
      {banner && (
        <View
          style={[
            styles.bannerContainer,
            { backgroundColor: theme.cardColor, borderBottomColor: theme.borderColor },
          ]}
        >
          <TouchableOpacity
            style={styles.bannerContent}
            onPress={() => handleClickAction(banner)}
            activeOpacity={0.8}
          >
            <Text style={[styles.bannerText, { color: theme.textColor }]} numberOfLines={2}>
              {banner.content.text || banner.content.body}
            </Text>
            {banner.content.dismissible !== false && (
              <IconButton
                icon="x"
                theme={theme}
                onPress={() => handleDismiss(banner)}
                accessibilityLabel="Dismiss"
              />
            )}
          </TouchableOpacity>
          {banner.content.buttons && banner.content.buttons.length > 0 && (
            <View style={styles.bannerButtons}>
              {banner.content.buttons.map((button, index) => (
                <PillButton
                  key={index}
                  title={button.text}
                  theme={theme}
                  variant={index === 0 ? "primary" : "ghost"}
                  height={32}
                  onPress={() => handleButtonPress(banner, index)}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {/* Post - modal overlay */}
      {post && (
        <Modal
          visible={true}
          transparent
          animationType="none"
          onRequestClose={() => handleDismiss(post)}
        >
          <View style={styles.modalOverlay}>
            <View
              style={[
                styles.postContainer,
                { backgroundColor: theme.surfaceColor, borderColor: theme.borderColor },
              ]}
            >
              {post.content.imageUrl && (
                <Image
                  source={{ uri: post.content.imageUrl }}
                  style={styles.postImage}
                  resizeMode="cover"
                />
              )}

              {post.content.dismissible !== false && (
                <View
                  style={[
                    styles.postClose,
                    { backgroundColor: theme.surfaceColor, borderColor: theme.borderColor },
                  ]}
                >
                  <IconButton
                    icon="x"
                    theme={theme}
                    onPress={() => handleDismiss(post)}
                    accessibilityLabel="Dismiss"
                  />
                </View>
              )}

              <TouchableOpacity
                style={styles.postContent}
                onPress={() => handleClickAction(post)}
                activeOpacity={0.8}
              >
                {post.content.title && (
                  <Text style={[styles.postTitle, { color: theme.textColor }]}>
                    {post.content.title}
                  </Text>
                )}
                {post.content.body && (
                  <Text style={[styles.postBody, { color: theme.textMuted }]}>
                    {post.content.body}
                  </Text>
                )}
              </TouchableOpacity>

              {post.content.buttons && post.content.buttons.length > 0 && (
                <View style={styles.postButtons}>
                  {post.content.buttons.map((button, index) => (
                    <PillButton
                      key={index}
                      title={button.text}
                      theme={theme}
                      variant={index === 0 ? "primary" : "ghost"}
                      block
                      onPress={() => handleButtonPress(post, index)}
                    />
                  ))}
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}

      {/* Chat - floating message bubble */}
      {chat && (
        <View
          style={[
            styles.chatContainer,
            chat.content.style === "inline" ? styles.chatInline : { bottom: chatBottomPosition },
          ]}
          testID="outbound-message"
        >
          <TouchableOpacity
            style={[
              styles.chatBubble,
              { backgroundColor: theme.surfaceColor, borderColor: theme.borderColor },
            ]}
            onPress={() => handleClickAction(chat)}
            activeOpacity={0.9}
            testID="outbound-message-bubble"
          >
            <Text style={[styles.chatText, { color: theme.textColor }]}>{chat.content.text}</Text>
            {chat.content.dismissible !== false && (
              <View style={styles.chatClose}>
                <IconButton
                  icon="x"
                  theme={theme}
                  onPress={() => handleDismiss(chat)}
                  accessibilityLabel="Dismiss"
                  testID="outbound-dismiss-button"
                />
              </View>
            )}
          </TouchableOpacity>
          {chat.content.buttons && chat.content.buttons.length > 0 && (
            <View style={styles.chatButtons}>
              {chat.content.buttons.map((button, index) => (
                <PillButton
                  key={index}
                  title={button.text}
                  theme={theme}
                  variant={index === 0 ? "primary" : "ghost"}
                  block
                  height={36}
                  onPress={() => handleButtonPress(chat, index)}
                  testID={`outbound-button-${index}`}
                />
              ))}
            </View>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // Banner styles
  bannerContainer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 48,
    paddingBottom: SPACING.lg,
    paddingLeft: SPACING.xxl,
    paddingRight: SPACING.md,
    borderBottomWidth: 1,
    zIndex: 1000,
  },
  bannerContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
  },
  bannerText: {
    flex: 1,
    fontSize: FONT_SIZES.body,
    fontWeight: "500",
  },
  bannerButtons: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: SPACING.md,
    gap: SPACING.md,
  },

  // Modal overlay
  modalOverlay: {
    flex: 1,
    backgroundColor: SCRIM,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.xxxl,
  },

  // Post styles
  postContainer: {
    borderRadius: RADII.panel,
    borderWidth: 1,
    width: SCREEN_WIDTH - 48,
    maxWidth: 400,
    overflow: "hidden",
  },
  postClose: {
    position: "absolute",
    top: SPACING.lg,
    right: SPACING.lg,
    zIndex: 10,
    borderWidth: 1,
    borderRadius: RADII.control,
  },
  postImage: {
    width: "100%",
    height: 180,
  },
  postContent: {
    padding: SPACING.xxl,
    paddingRight: 52,
    gap: SPACING.md,
  },
  postTitle: {
    fontSize: FONT_SIZES.title,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  postBody: {
    fontSize: FONT_SIZES.body,
    lineHeight: 21,
  },
  postButtons: {
    padding: SPACING.xxl,
    paddingTop: 0,
    gap: SPACING.md,
  },

  // Chat styles - positioned to not block the launcher
  chatContainer: {
    position: "absolute",
    right: 16,
    maxWidth: 280,
    zIndex: 999,
  },
  chatInline: {
    position: "relative",
    bottom: 0,
    right: 0,
    maxWidth: "100%",
  },
  chatBubble: {
    borderRadius: RADII.bubble,
    borderBottomRightRadius: RADII.bubbleTail,
    borderWidth: 1,
    paddingVertical: SPACING.lg,
    paddingLeft: SPACING.xl,
    paddingRight: 40,
  },
  chatText: {
    fontSize: FONT_SIZES.body,
    lineHeight: 21,
  },
  chatClose: {
    position: "absolute",
    top: SPACING.xs,
    right: SPACING.xs,
  },
  chatButtons: {
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
});
