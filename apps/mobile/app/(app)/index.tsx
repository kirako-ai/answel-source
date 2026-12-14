import { View, FlatList, TouchableOpacity, RefreshControl, ScrollView } from "react-native";
import { Text, TextInput } from "../../src/components/Themed";
import { createUseStyles, useTheme } from "../../src/theme";
import { useAuth } from "../../src/contexts/AuthContext";
import { router } from "expo-router";
import { useState, useCallback, useEffect, useMemo } from "react";
import {
  INBOX_SEARCH_DATE_PRESETS,
  getInboxSearchDateFrom,
  splitHighlightedText,
  type InboxSearchDatePreset,
} from "@answel/types";
import type { Id } from "@answel/convex/dataModel";
import { useInboxConvex, useVisitorPresenceConvex } from "../../src/hooks/convex/useInboxConvex";
import type {
  MobileAssigneeFilter,
  MobileAssigneeView,
  MobileConversationItem as ConversationItem,
  MobileConversationStatus,
} from "../../src/hooks/convex/types";
import { getAssigneeInitials, getAssigneeName } from "../../src/utils/assignee";
import { buildSearchArgs } from "../../src/utils/inboxSearch";
import { getConversationPreviewText } from "../../src/utils/messageTranslation";

const ASSIGNEE_VIEWS: Array<{ value: MobileAssigneeView; label: string }> = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
  { value: "unassigned", label: "Unassigned" },
];

function PresenceIndicator({ visitorId }: { visitorId: string }) {
  const styles = useStyles();
  const { isOnline } = useVisitorPresenceConvex(visitorId);
  return (
    <View
      style={[styles.presenceIndicator, isOnline ? styles.presenceOnline : styles.presenceOffline]}
    />
  );
}

function formatTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

const SEARCH_DEBOUNCE_MS = 300;

/** Text with the words that match the search in bold (#185). */
function HighlightedText({
  text,
  terms,
  style,
  numberOfLines,
}: {
  text: string;
  terms: readonly string[];
  style: object;
  numberOfLines?: number;
}) {
  const styles = useStyles();
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {splitHighlightedText(text, terms).map((segment, index) =>
        segment.match ? (
          <Text key={index} style={styles.highlight}>
            {segment.text}
          </Text>
        ) : (
          segment.text
        )
      )}
    </Text>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.filterButtonActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <Text style={[styles.chipText, selected && styles.filterTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ConversationListItem({
  item,
  onPress,
  searchTerms,
}: {
  item: ConversationItem;
  onPress: () => void;
  searchTerms?: readonly string[];
}) {
  const styles = useStyles();
  const visitorName =
    item.visitor?.name || item.visitor?.email || item.visitor?.readableId || "Anonymous Contact";
  const lastMessagePreview =
    (item.lastMessage && getConversationPreviewText(item.lastMessage)) || "No messages yet";
  const time = formatTime(item.lastMessageAt || item.createdAt);

  return (
    <TouchableOpacity style={styles.conversationItem} onPress={onPress}>
      <View style={styles.avatarContainer}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{visitorName.charAt(0).toUpperCase()}</Text>
        </View>
        {item.visitorId && <PresenceIndicator visitorId={item.visitorId} />}
      </View>
      <View style={styles.conversationContent}>
        <View style={styles.conversationHeader}>
          {searchTerms && item.matchedContact ? (
            <HighlightedText
              text={visitorName}
              terms={searchTerms}
              style={styles.visitorName}
              numberOfLines={1}
            />
          ) : (
            <Text style={styles.visitorName} numberOfLines={1}>
              {visitorName}
            </Text>
          )}
          <View style={styles.headerRight}>
            {item.unreadByAgent != null && item.unreadByAgent > 0 ? (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadText}>{item.unreadByAgent}</Text>
              </View>
            ) : null}
            <Text style={styles.time}>{time}</Text>
          </View>
        </View>
        {searchTerms && item.match ? (
          <HighlightedText
            text={item.match.snippet}
            terms={searchTerms}
            style={styles.lastMessage}
            numberOfLines={2}
          />
        ) : (
          <Text style={styles.lastMessage} numberOfLines={2}>
            {lastMessagePreview}
          </Text>
        )}
        <View style={styles.statusContainer}>
          <View style={styles.statusBadge}>
            <View style={[styles.statusDot, styles[`status_${item.status}`]]} />
            <Text style={[styles.statusText, styles[`statusText_${item.status}`]]}>
              {item.status}
            </Text>
          </View>
          {item.assignee ? (
            <View
              style={styles.assigneeBadge}
              accessibilityLabel={`Assigned to ${getAssigneeName(item.assignee)}`}
            >
              <Text style={styles.assigneeBadgeText}>{getAssigneeInitials(item.assignee)}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function InboxScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { activeWorkspaceId } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<MobileConversationStatus | undefined>(undefined);
  const [assignee, setAssignee] = useState<MobileAssigneeFilter>("all");
  // Inbox search (#185)
  const [searchText, setSearchText] = useState("");
  const [debouncedSearchText, setDebouncedSearchText] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [channelFilter, setChannelFilter] = useState<"chat" | "email" | undefined>(undefined);
  const [tagFilter, setTagFilter] = useState<Id<"tags"> | undefined>(undefined);
  const [datePreset, setDatePreset] = useState<InboxSearchDatePreset>("any");
  // Taken when the preset is picked, so the query arguments stay stable
  const lastMessageFrom = useMemo(
    () => getInboxSearchDateFrom(datePreset, Date.now()),
    [datePreset]
  );

  useEffect(() => {
    const timeoutId = setTimeout(() => setDebouncedSearchText(searchText), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeoutId);
  }, [searchText]);

  const isAssigneeView = assignee === "all" || assignee === "mine" || assignee === "unassigned";
  const searchArgs = activeWorkspaceId
    ? buildSearchArgs(activeWorkspaceId, {
        text: debouncedSearchText,
        status: statusFilter,
        assignee,
        channel: channelFilter,
        tagId: tagFilter,
        lastMessageFrom,
      })
    : null;
  const { inboxPage, searchResult, tags, members } = useInboxConvex({
    workspaceId: activeWorkspaceId,
    status: statusFilter,
    assigneeView: isAssigneeView ? (assignee as MobileAssigneeView) : "all",
    searchArgs,
  });
  const isSearching = searchArgs !== null;
  const conversations = (isSearching ? searchResult?.conversations : inboxPage?.conversations) as
    | ConversationItem[]
    | undefined;
  const isLoading = isSearching ? searchResult === undefined : inboxPage === undefined;
  const activeFilterCount =
    (channelFilter ? 1 : 0) +
    (tagFilter ? 1 : 0) +
    (datePreset !== "any" ? 1 : 0) +
    (isAssigneeView ? 0 : 1);

  const clearSearch = () => {
    setSearchText("");
    setDebouncedSearchText("");
    setChannelFilter(undefined);
    setTagFilter(undefined);
    setDatePreset("any");
    if (!isAssigneeView) {
      setAssignee("all");
    }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1000);
  }, []);

  const handleConversationPress = (id: string) => {
    router.push({
      pathname: "/(app)/conversation/[id]",
      params: { id },
    });
  };

  const renderItem = ({ item }: { item: ConversationItem }) => (
    <ConversationListItem
      item={item}
      onPress={() => handleConversationPress(item._id)}
      searchTerms={isSearching ? (searchResult?.terms ?? []) : undefined}
    />
  );

  return (
    <View style={styles.container}>
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search messages and contacts"
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="never"
          accessibilityLabel="Search conversations"
        />
        {(searchText.length > 0 || activeFilterCount > 0) && (
          <TouchableOpacity
            onPress={clearSearch}
            style={styles.searchAction}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <Text style={styles.searchActionText}>Clear</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => setShowFilters((open) => !open)}
          style={styles.searchAction}
          accessibilityRole="button"
          accessibilityState={{ expanded: showFilters }}
        >
          <Text
            style={[styles.searchActionText, activeFilterCount > 0 && styles.searchActionActive]}
          >
            {activeFilterCount > 0 ? `Filters (${activeFilterCount})` : "Filters"}
          </Text>
        </TouchableOpacity>
      </View>
      {showFilters && (
        <View style={styles.filtersPanel}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <Text style={styles.chipRowLabel}>Channel</Text>
            <FilterChip
              label="All"
              selected={!channelFilter}
              onPress={() => setChannelFilter(undefined)}
            />
            <FilterChip
              label="Chat"
              selected={channelFilter === "chat"}
              onPress={() => setChannelFilter("chat")}
            />
            <FilterChip
              label="Email"
              selected={channelFilter === "email"}
              onPress={() => setChannelFilter("email")}
            />
          </ScrollView>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            <Text style={styles.chipRowLabel}>Last message</Text>
            {INBOX_SEARCH_DATE_PRESETS.map((preset) => (
              <FilterChip
                key={preset.value}
                label={preset.label}
                selected={datePreset === preset.value}
                onPress={() => setDatePreset(preset.value)}
              />
            ))}
          </ScrollView>
          {tags && tags.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
              <Text style={styles.chipRowLabel}>Tag</Text>
              <FilterChip
                label="Any"
                selected={!tagFilter}
                onPress={() => setTagFilter(undefined)}
              />
              {tags.map((tag) => (
                <FilterChip
                  key={tag._id}
                  label={tag.name}
                  selected={tagFilter === tag._id}
                  onPress={() => setTagFilter(tag._id)}
                />
              ))}
            </ScrollView>
          ) : null}
          {members && members.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
              <Text style={styles.chipRowLabel}>Assigned to</Text>
              {members.map((member) => (
                <FilterChip
                  key={member.userId}
                  label={getAssigneeName(member)}
                  selected={assignee === member.userId}
                  onPress={() =>
                    setAssignee((current) => (current === member.userId ? "all" : member.userId))
                  }
                />
              ))}
            </ScrollView>
          ) : null}
        </View>
      )}
      <View style={[styles.filterContainer, styles.assigneeFilterContainer]}>
        {ASSIGNEE_VIEWS.map((view) => (
          <TouchableOpacity
            key={view.value}
            style={[styles.filterButton, assignee === view.value && styles.filterButtonActive]}
            onPress={() => setAssignee(view.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: assignee === view.value }}
          >
            <Text style={[styles.filterText, assignee === view.value && styles.filterTextActive]}>
              {view.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.filterContainer}>
        {(["all", "open", "closed", "snoozed"] as const).map((status) => (
          <TouchableOpacity
            key={status}
            style={[
              styles.filterButton,
              (status === "all" ? !statusFilter : statusFilter === status) &&
                styles.filterButtonActive,
            ]}
            onPress={() => setStatusFilter(status === "all" ? undefined : status)}
          >
            <Text
              style={[
                styles.filterText,
                (status === "all" ? !statusFilter : statusFilter === status) &&
                  styles.filterTextActive,
              ]}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={conversations}
        renderItem={renderItem}
        keyExtractor={(item) => item._id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.textMuted}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>
              {isLoading
                ? isSearching
                  ? "Searching..."
                  : "Loading..."
                : isSearching
                  ? "No conversations match this search"
                  : "No conversations yet"}
            </Text>
          </View>
        }
      />

      <TouchableOpacity
        style={styles.settingsButton}
        onPress={() => router.push("/(app)/settings")}
        accessibilityRole="button"
        accessibilityLabel="Settings"
      >
        <Text style={styles.settingsButtonText}>Settings</Text>
      </TouchableOpacity>
    </View>
  );
}

// Flat layout of the identity (docs/design.md): borders of 1 px, no shadows, labels in Geist Mono
// capitals, statuses preceded by a dot, accent kept for the rare calls to action.
const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 8,
    backgroundColor: t.colors.bg,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: t.radii.input,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    backgroundColor: t.colors.surface,
    fontSize: 15,
  },
  searchAction: {
    paddingVertical: 8,
  },
  searchActionText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
    color: t.colors.textMuted,
  },
  searchActionActive: {
    color: t.colors.accent,
  },
  filtersPanel: {
    backgroundColor: t.colors.bg,
    paddingTop: 4,
  },
  chipRow: {
    flexGrow: 0,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  chipRowLabel: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.88,
    color: t.colors.textMuted,
    alignSelf: "center",
    marginRight: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.border,
    marginRight: 6,
  },
  chipText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    color: t.colors.textMuted,
  },
  highlight: {
    fontWeight: "700",
    color: t.colors.text,
  },
  filterContainer: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: t.colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
    gap: 8,
  },
  // Filter pill: the active one is circled in the text color
  filterButton: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  filterButtonActive: {
    borderColor: t.colors.text,
    backgroundColor: t.colors.surface2,
  },
  filterText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
    color: t.colors.textMuted,
  },
  filterTextActive: {
    color: t.colors.text,
  },
  listContent: {
    flexGrow: 1,
    paddingBottom: 88,
  },
  conversationItem: {
    flexDirection: "row",
    padding: 16,
    backgroundColor: t.colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: {
    color: t.colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
  conversationContent: {
    flex: 1,
  },
  conversationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  visitorName: {
    fontSize: 16,
    fontWeight: "600",
    flex: 1,
    marginRight: 8,
  },
  time: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    color: t.colors.textMuted,
  },
  lastMessage: {
    fontSize: 14,
    color: t.colors.textMuted,
    marginBottom: 8,
  },
  statusContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  assigneeFilterContainer: {
    paddingBottom: 0,
    borderBottomWidth: 0,
  },
  assigneeBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  assigneeBadgeText: {
    fontFamily: t.fonts.mono,
    fontSize: 9,
    color: t.colors.textMuted,
  },
  // Status: "● OPEN" in Geist Mono capitals, colored by status
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  status_open: {
    backgroundColor: t.colors.statusOpen,
  },
  status_closed: {
    backgroundColor: t.colors.textMuted,
  },
  status_snoozed: {
    backgroundColor: t.colors.statusSnoozed,
  },
  statusText: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.88,
  },
  statusText_open: {
    color: t.colors.statusOpen,
  },
  statusText_closed: {
    color: t.colors.textMuted,
  },
  statusText_snoozed: {
    color: t.colors.statusSnoozed,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 32,
  },
  emptyText: {
    fontSize: 16,
    color: t.colors.textMuted,
  },
  settingsButton: {
    position: "absolute",
    bottom: 24,
    right: 24,
    paddingHorizontal: 18,
    height: 44,
    borderRadius: t.radii.button,
    backgroundColor: t.colors.surface2,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    justifyContent: "center",
    alignItems: "center",
  },
  settingsButtonText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
  },
  avatarContainer: {
    position: "relative",
    alignSelf: "flex-start",
    marginRight: 12,
  },
  presenceIndicator: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: t.colors.bg,
  },
  presenceOnline: {
    backgroundColor: t.colors.statusOpen,
  },
  presenceOffline: {
    backgroundColor: t.colors.borderStrong,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  // Unread count: neutral inverse, the accent stays for the main action
  unreadBadge: {
    backgroundColor: t.colors.text,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    minWidth: 20,
    alignItems: "center",
  },
  unreadText: {
    color: t.colors.bg,
    fontFamily: t.fonts.mono,
    fontSize: 11,
  },
}));
