import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ScrollView,
  type ViewStyle,
} from "react-native";
import { useArticles, useArticleSearch, useArticle } from "../hooks/useArticles";
import { useMessengerSettings, type AnswelTheme } from "../hooks/useMessengerSettings";
import { withPrimaryColor } from "../theme/theme";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { Icon } from "./icons";
import { EmptyState, Label, PillButton } from "./ui";
import type { Id } from "@answel/convex/dataModel";

type HelpCenterView = "search" | "article";

interface AnswelHelpCenterProps {
  onStartConversation?: () => void;
  style?: ViewStyle;
  primaryColor?: string;
  onViewChange?: (view: "search" | "article") => void;
  controlledView?: "search" | "article";
}

export function AnswelHelpCenter({
  onStartConversation,
  style: _style,
  primaryColor,
  onViewChange,
  controlledView,
}: AnswelHelpCenterProps) {
  const { theme: baseTheme } = useMessengerSettings();
  const theme = withPrimaryColor(baseTheme, primaryColor);
  const [view, setView] = useState<HelpCenterView>("search");
  const [selectedArticleId, setSelectedArticleId] = useState<Id<"articles"> | null>(null);

  // Sync with parent-controlled view when it changes
  useEffect(() => {
    if (controlledView !== undefined && controlledView !== view) {
      setView(controlledView);
      if (controlledView === "search") {
        setSelectedArticleId(null);
      }
    }
  }, [controlledView]);

  const handleSelectArticle = (articleId: Id<"articles">) => {
    setSelectedArticleId(articleId);
    setView("article");
    onViewChange?.("article");
  };

  return (
    <>
      {view === "search" ? (
        <ArticleSearch
          onSelectArticle={handleSelectArticle}
          onStartConversation={onStartConversation}
          theme={theme}
        />
      ) : (
        <ArticleDetail
          articleId={selectedArticleId!}
          onStartConversation={onStartConversation}
          theme={theme}
        />
      )}
    </>
  );
}

interface ArticleSearchProps {
  onSelectArticle: (id: Id<"articles">) => void;
  onStartConversation?: () => void;
  theme: AnswelTheme;
}

function ArticleSearch({
  onSelectArticle,
  onStartConversation,
  theme,
}: ArticleSearchProps) {
  const [query, setQuery] = useState("");
  const { articles, isLoading: isLoadingArticles } = useArticles();
  const { results, isLoading: isSearching } = useArticleSearch(query);

  const displayArticles = query.length >= 2 ? results : articles;
  const isLoading = query.length >= 2 ? isSearching : isLoadingArticles;

  const lastIndex = displayArticles.length - 1;

  return (
    <View style={[styles.searchContainer, { backgroundColor: theme.surfaceColor }]}>
      <View
        style={[
          styles.searchInputContainer,
          { backgroundColor: theme.surfaceColor, borderColor: theme.borderStrongColor },
        ]}
      >
        <Icon name="search" color={theme.textMuted} size={16} />
        <TextInput
          style={[styles.searchInput, { color: theme.textColor }]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search for help..."
          placeholderTextColor={theme.textMuted}
        />
      </View>

      {isLoading ? (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>
            {query.length >= 2 ? "Searching..." : "Loading..."}
          </Text>
        </View>
      ) : displayArticles.length === 0 ? (
        <EmptyState
          theme={theme}
          icon={query.length >= 2 ? "search" : "help"}
          title={query.length >= 2 ? "No articles found" : "Help Center"}
          description={
            query.length >= 2
              ? "Try different keywords or start a conversation"
              : "Search for articles or browse below"
          }
        >
          {onStartConversation && (
            <PillButton
              title="Start a conversation"
              theme={theme}
              onPress={onStartConversation}
              style={{ marginTop: SPACING.md }}
            />
          )}
        </EmptyState>
      ) : (
        <FlatList
          data={displayArticles}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <Label theme={theme} style={styles.sectionLabel}>
              {query.length >= 2 ? "Results" : "Articles"}
            </Label>
          }
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={[
                styles.articleItem,
                { backgroundColor: theme.cardColor, borderColor: theme.borderColor },
                index === 0 && styles.articleItemFirst,
                index === lastIndex && styles.articleItemLast,
              ]}
              onPress={() => onSelectArticle(item._id)}
            >
              <Icon name="file" color={theme.textMuted} size={16} />
              <View style={styles.articleContent}>
                <Text style={[styles.articleTitle, { color: theme.textColor }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.articleExcerpt, { color: theme.textMuted }]} numberOfLines={2}>
                  {item.content.slice(0, 100)}...
                </Text>
              </View>
              <Icon name="chevron-right" color={theme.textMuted} size={16} />
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

interface ArticleDetailProps {
  articleId: Id<"articles">;
  onStartConversation?: () => void;
  theme: AnswelTheme;
}

function ArticleDetail({
  articleId,
  onStartConversation,
  theme,
}: ArticleDetailProps) {
  const { article, isLoading } = useArticle(articleId);

  return (
    <View style={[styles.detailContainer, { backgroundColor: theme.surfaceColor }]}>
      {isLoading ? (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>Loading article...</Text>
        </View>
      ) : article ? (
        <ScrollView style={styles.articleDetailContent}>
          <Text style={[styles.articleDetailTitle, { color: theme.textColor }]}>
            {article.title}
          </Text>
          <Text style={[styles.articleDetailBody, { color: theme.textColor }]}>
            {article.content}
          </Text>

          {onStartConversation && (
            <View
              style={[
                styles.articleActions,
                { backgroundColor: theme.cardColor, borderColor: theme.borderColor },
              ]}
            >
              <Text style={[styles.articleActionsTitle, { color: theme.textColor }]}>
                Still need help?
              </Text>
              <PillButton
                title="Start a conversation"
                theme={theme}
                onPress={onStartConversation}
                icon="arrow-right"
              />
            </View>
          )}
        </ScrollView>
      ) : (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: theme.textMuted }]}>Article not found</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  searchContainer: {
    flex: 1,
  },
  detailContainer: {
    flex: 1,
  },
  searchInputContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    height: 40,
    marginHorizontal: SPACING.xl,
    marginTop: SPACING.xxl,
    marginBottom: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    borderWidth: 1,
    borderRadius: RADII.input,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    padding: 0,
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
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  sectionLabel: {
    marginBottom: SPACING.md,
  },
  articleItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.ml,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 11,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopWidth: 1,
  },
  articleItemFirst: {
    borderTopLeftRadius: RADII.card,
    borderTopRightRadius: RADII.card,
  },
  articleItemLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: RADII.card,
    borderBottomRightRadius: RADII.card,
  },
  articleContent: {
    flex: 1,
    minWidth: 0,
  },
  articleTitle: {
    fontSize: 13.5,
    fontWeight: "500",
    marginBottom: SPACING.xxs,
  },
  articleExcerpt: {
    fontSize: FONT_SIZES.small,
    lineHeight: 18,
  },
  articleDetailContent: {
    flex: 1,
    padding: SPACING.xxl,
  },
  articleDetailTitle: {
    fontSize: FONT_SIZES.display,
    fontWeight: "600",
    letterSpacing: -0.5,
    marginBottom: SPACING.lg,
  },
  articleDetailBody: {
    fontSize: FONT_SIZES.bodyLarge,
    lineHeight: 23,
  },
  articleActions: {
    marginTop: SPACING.xxxl,
    marginBottom: SPACING.xxxl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderRadius: RADII.card,
    alignItems: "flex-start",
    gap: SPACING.lg,
  },
  articleActionsTitle: {
    fontSize: FONT_SIZES.body,
    fontWeight: "600",
  },
});
