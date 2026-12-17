import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
} from "react-native";
import {
  getDefaultHomeConfig,
  type HomeCard,
  type NormalizedHomeConfig,
} from "@answel/types";
import type { Id } from "@answel/convex/dataModel";
import { useArticleSearch, useArticles } from "../hooks/useArticles";
import { useConversations } from "../hooks/useConversations";
import { useMessengerSettings, type AnswelTheme } from "../hooks/useMessengerSettings";
import { useOfficeHours } from "../hooks/useOfficeHours";
import { FONT_SIZES, FONTS, RADII, SPACING } from "../theme/tokens";
import { Icon } from "./icons";
import { Card, Label, PillButton } from "./ui";
import { sdkQueryRef, useSdkQuery } from "../internal/convex";
import { useSdkResolvedWorkspaceId } from "../internal/answelContext";

interface Conversation {
  _id: Id<"conversations">;
  updatedAt: number;
  lastMessageAt?: number;
  unreadByVisitor?: number;
  lastMessage?: {
    content: string;
    senderType: string;
  };
}

interface AnswelHomeProps {
  workspaceId: string;
  visitorId: string | null;
  isIdentified: boolean;
  onStartConversation: () => void;
  onSelectConversation: (id: string) => void;
  onSelectArticle: (id: string) => void;
  onSearch: (query: string) => void;
  style?: object;
}

const HOME_CONFIG_REF = sdkQueryRef("messengerSettings:getPublicHomeConfig");

export function useHomeConfig(workspaceId: string | undefined, isIdentified: boolean) {
  const resolvedWorkspaceId = useSdkResolvedWorkspaceId(workspaceId);
  const homeConfig = useSdkQuery<NormalizedHomeConfig>(
    HOME_CONFIG_REF,
    resolvedWorkspaceId ? { workspaceId: resolvedWorkspaceId, isIdentified } : "skip"
  ) as NormalizedHomeConfig | undefined;

  return homeConfig ?? getDefaultHomeConfig();
}

// ============================================================================
// Component
// ============================================================================

export function AnswelHome({
  workspaceId,
  visitorId: _visitorId,
  isIdentified,
  onStartConversation,
  onSelectConversation,
  onSelectArticle,
  onSearch,
  style,
}: AnswelHomeProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const { theme, settings } = useMessengerSettings();
  const homeConfig = useHomeConfig(workspaceId, isIdentified);
  const { conversations } = useConversations();
  const { articles: featuredArticles } = useArticles();
  const { results: searchResults } = useArticleSearch(searchQuery);
  const { isOpen, expectedReplyTime } = useOfficeHours();

  if (!homeConfig?.enabled) {
    return null;
  }

  const recentConversations = (conversations as Conversation[] | undefined)
    ?.filter((c) => {
      const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
      return (c.lastMessageAt || c.updatedAt) > threeDaysAgo;
    })
    .slice(0, 3);

  const renderCard = (card: HomeCard) => {
    switch (card.type) {
      case "welcome":
        return (
          <View key={card.id} style={styles.welcome}>
            <Text style={[styles.greet, { color: theme.textColor }]}>
              {settings?.welcomeMessage || "Hi there!"}
            </Text>
            {settings?.teamIntroduction && (
              <Text style={[styles.greetSub, { color: theme.textMuted }]}>
                {settings.teamIntroduction}
              </Text>
            )}
          </View>
        );

      case "search":
        return (
          <View key={card.id} style={styles.section}>
            <View
              style={[
                styles.searchInputWrapper,
                { backgroundColor: theme.surfaceColor, borderColor: theme.borderStrongColor },
              ]}
            >
              <Icon name="search" color={theme.textMuted} size={16} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={() => searchQuery.trim() && onSearch(searchQuery)}
                placeholder="Search for help..."
                placeholderTextColor={theme.textMuted}
                style={[styles.searchInput, { color: theme.textColor }]}
                returnKeyType="search"
              />
            </View>
            {searchQuery.length >= 2 && searchResults && searchResults.length > 0 && (
              <Card theme={theme}>
                {searchResults.slice(0, 5).map((article, index) => (
                  <HomeRow
                    key={article._id}
                    theme={theme}
                    first={index === 0}
                    onPress={() => onSelectArticle(article._id)}
                    icon
                    title={article.title}
                  />
                ))}
              </Card>
            )}
          </View>
        );

      case "conversations":
        return (
          <View key={card.id} style={styles.section}>
            <Label theme={theme}>Recent conversations</Label>
            {recentConversations && recentConversations.length > 0 ? (
              <Card theme={theme}>
                {recentConversations.map((conv, index) => (
                  <HomeRow
                    key={conv._id}
                    theme={theme}
                    first={index === 0}
                    onPress={() => onSelectConversation(conv._id)}
                    title={conv.lastMessage?.content || "No messages yet"}
                    unread={conv.unreadByVisitor}
                  />
                ))}
              </Card>
            ) : (
              <Card theme={theme} style={styles.emptyCard}>
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  No recent conversations
                </Text>
              </Card>
            )}
          </View>
        );

      case "startConversation":
        return (
          <Card key={card.id} theme={theme} style={styles.startCard}>
            <Text style={[styles.startTitle, { color: theme.textColor }]}>Send us a message</Text>
            {expectedReplyTime ? (
              <View style={styles.replyTime}>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: isOpen ? theme.statusOpenColor : theme.textMuted },
                  ]}
                />
                <Text style={[styles.replyTimeText, { color: theme.textMuted }]}>
                  Usually replies in {expectedReplyTime}
                </Text>
              </View>
            ) : null}
            <PillButton
              title="New conversation"
              theme={theme}
              onPress={onStartConversation}
              icon="arrow-right"
              block
              style={styles.startButton}
            />
          </Card>
        );

      case "featuredArticles":
        return (
          <View key={card.id} style={styles.section}>
            <Label theme={theme}>Popular articles</Label>
            {featuredArticles && featuredArticles.length > 0 ? (
              <Card theme={theme}>
                {featuredArticles.slice(0, 5).map((article, index) => (
                  <HomeRow
                    key={article._id}
                    theme={theme}
                    first={index === 0}
                    onPress={() => onSelectArticle(article._id)}
                    icon
                    title={article.title}
                  />
                ))}
              </Card>
            ) : (
              <Card theme={theme} style={styles.emptyCard}>
                <Text style={[styles.emptyText, { color: theme.textMuted }]}>
                  No articles available
                </Text>
              </Card>
            )}
          </View>
        );

      case "announcements":
        return (
          <View key={card.id} style={styles.section}>
            <Label theme={theme}>Announcements</Label>
            <Card theme={theme} style={styles.emptyCard}>
              <Text style={[styles.emptyText, { color: theme.textMuted }]}>No announcements</Text>
            </Card>
          </View>
        );

      default:
        return null;
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.surfaceColor }, style]}
      contentContainerStyle={styles.contentContainer}
    >
      {homeConfig.cards.map(renderCard)}
    </ScrollView>
  );
}

function HomeRow({
  theme,
  title,
  onPress,
  first,
  icon = false,
  unread,
}: {
  theme: AnswelTheme;
  title: string;
  onPress: () => void;
  first: boolean;
  icon?: boolean;
  unread?: number;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: theme.borderColor }]}
    >
      {icon && <Icon name="file" color={theme.textMuted} size={16} />}
      <Text style={[styles.rowTitle, { color: theme.textColor }]} numberOfLines={1}>
        {title}
      </Text>
      {unread && unread > 0 ? (
        <View style={[styles.unreadBadge, { backgroundColor: theme.primaryColor }]}>
          <Text style={[styles.unreadBadgeText, { color: theme.textOnPrimary }]}>{unread}</Text>
        </View>
      ) : null}
      <Icon name="chevron-right" color={theme.textMuted} size={16} />
    </TouchableOpacity>
  );
}

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.xxl,
    gap: SPACING.lg,
  },
  welcome: {
    gap: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  greet: {
    fontSize: FONT_SIZES.display,
    fontWeight: "600",
    letterSpacing: -0.5,
    lineHeight: 27,
  },
  greetSub: {
    fontSize: FONT_SIZES.display,
    fontWeight: "500",
    letterSpacing: -0.5,
    lineHeight: 27,
  },
  section: {
    gap: SPACING.md,
  },
  searchInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    height: 40,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.input,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    padding: 0,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.ml,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 11,
  },
  rowTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "500",
  },
  unreadBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: RADII.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadgeText: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    fontWeight: "600",
  },
  startCard: {
    padding: SPACING.xl,
  },
  startTitle: {
    fontSize: FONT_SIZES.body,
    fontWeight: "600",
  },
  replyTime: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    marginTop: SPACING.ml,
  },
  replyTimeText: {
    fontSize: FONT_SIZES.caption,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  startButton: {
    marginTop: SPACING.lg,
  },
  emptyCard: {
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.xxl,
    alignItems: "center",
  },
  emptyText: {
    fontSize: FONT_SIZES.small,
  },
});

export default AnswelHome;
