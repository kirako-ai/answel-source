import React, { useState } from "react";
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity } from "react-native";
import { AnswelMessenger } from "./AnswelMessenger";
import { AnswelHelpCenter } from "./AnswelHelpCenter";
import { AnswelTickets } from "./AnswelTickets";
import { AnswelChecklist } from "./AnswelChecklist";
import { AnswelHome, useHomeConfig } from "./AnswelHome";
import { TabIcon } from "./TabIcon";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { useOfficeHours } from "../hooks/useOfficeHours";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { EmptyState, IconButton, LogoTile } from "./ui";
import type {
  MessengerConversationId,
  MessengerNestedView,
} from "./messengerCompositionTypes";

export type MainTab = "home" | "messages" | "help" | "tours" | "tasks" | "tickets";
export type MessengerView = "tabs" | "conversation" | "article" | "email-capture";

export interface MessengerContentProps {
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  messengerView: MessengerView;
  setMessengerView: (view: MessengerView) => void;
  selectedConversationId: MessengerConversationId;
  setSelectedConversationId: (id: MessengerConversationId) => void;
  selectedArticleId: string | null;
  setSelectedArticleId: (id: string | null) => void;
  availableTabs: MainTab[];
  onClose: () => void;
  enableMessages: boolean;
  enableHelpCenter: boolean;
  enableTickets: boolean;
  enableChecklists: boolean;
  workspaceId: string;
  visitorId: string | null;
  isIdentified: boolean;
}

export function MessengerContent({
  activeTab,
  setActiveTab,
  messengerView,
  setMessengerView,
  selectedConversationId,
  setSelectedConversationId,
  selectedArticleId: _selectedArticleId,
  setSelectedArticleId,
  availableTabs,
  onClose,
  enableMessages,
  enableHelpCenter,
  enableTickets,
  enableChecklists,
  workspaceId,
  visitorId,
  isIdentified,
}: MessengerContentProps) {
  const { theme, settings } = useMessengerSettings();
  const { isOpen, expectedReplyTime } = useOfficeHours();
  const homeConfig = useHomeConfig(workspaceId, isIdentified);

  // Track nested view state from child components
  const [messengerNestedView, setMessengerNestedView] = useState<MessengerNestedView>("list");
  const [messengerConversationId, setMessengerConversationId] = useState<MessengerConversationId>(
    null
  );
  const [helpCenterNestedView, setHelpCenterNestedView] = useState<"search" | "article">("search");
  const handleMessengerConversationChange = (conversationId: MessengerConversationId) => {
    setMessengerConversationId(conversationId);
  };

  // Determine if we're in a nested view (conversation or article detail)
  const isInNestedView =
    (activeTab === "messages" && messengerNestedView === "conversation") ||
    (activeTab === "help" && helpCenterNestedView === "article");

  const getTitle = () => {
    if (activeTab === "messages" && messengerNestedView === "conversation") {
      return "Chat";
    }
    if (activeTab === "help" && helpCenterNestedView === "article") {
      return "Article";
    }
    switch (activeTab) {
      case "home":
        return "Home";
      case "messages":
        return "Messages";
      case "help":
        return "Help Center";
      case "tours":
        return "Tours";
      case "tickets":
        return "Tickets";
      case "tasks":
        return "Tasks";
      default:
        return "Home";
    }
  };

  const handleBack = () => {
    if (activeTab === "messages" && messengerNestedView === "conversation") {
      setMessengerNestedView("list");
    } else if (activeTab === "help" && helpCenterNestedView === "article") {
      setHelpCenterNestedView("search");
    } else {
      setMessengerView("tabs");
      setSelectedConversationId(null);
      setSelectedArticleId(null);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.surfaceColor }]}>
      {/* Header: back on nested views, client logo, title and reply time, close */}
      <View
        style={[
          styles.header,
          { backgroundColor: theme.surfaceColor, borderBottomColor: theme.borderColor },
        ]}
      >
        {isInNestedView && (
          <IconButton
            icon="chevron-left"
            theme={theme}
            onPress={handleBack}
            accessibilityLabel="Back"
          />
        )}
        <LogoTile theme={theme} logoUrl={settings.logo} />
        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, { color: theme.textColor }]} numberOfLines={1}>
            {getTitle()}
          </Text>
          {expectedReplyTime ? (
            <View style={styles.headerSubtitleRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isOpen ? theme.statusOpenColor : theme.textMuted },
                ]}
              />
              <Text style={[styles.headerSubtitle, { color: theme.textMuted }]} numberOfLines={1}>
                Usually replies in {expectedReplyTime}
              </Text>
            </View>
          ) : null}
        </View>
        <IconButton icon="x" theme={theme} onPress={onClose} accessibilityLabel="Close" />
      </View>

      {/* Content */}
      <View style={styles.content}>
        {messengerView === "tabs" && (
          <>
            {activeTab === "home" && homeConfig?.enabled && (
              <AnswelHome
                workspaceId={workspaceId}
                visitorId={visitorId}
                isIdentified={isIdentified}
                onStartConversation={() => {
                  setActiveTab("messages");
                }}
                onSelectConversation={() => {
                  setActiveTab("messages");
                }}
                onSelectArticle={() => {
                  setActiveTab("help");
                }}
                onSearch={() => {
                  setActiveTab("help");
                }}
                style={styles.tabContent}
              />
            )}
            {activeTab === "messages" && enableMessages && (
              <AnswelMessenger
                onClose={onClose}
                style={styles.tabContent}
                onViewChange={setMessengerNestedView}
                controlledView={messengerNestedView}
                activeConversationId={messengerConversationId}
                onConversationChange={handleMessengerConversationChange}
              />
            )}
            {activeTab === "help" && enableHelpCenter && (
              <AnswelHelpCenter
                style={styles.tabContent}
                onViewChange={setHelpCenterNestedView}
                controlledView={helpCenterNestedView}
              />
            )}
            {activeTab === "tours" && (
              <EmptyState
                theme={theme}
                icon="map"
                title="Product Tours"
                description="Product tours guide you through features. Available tours will appear here."
              />
            )}
            {activeTab === "tickets" && enableTickets && (
              <AnswelTickets style={styles.tabContent} />
            )}
            {activeTab === "tasks" && enableChecklists && (
              <AnswelChecklist style={styles.tabContent} />
            )}
          </>
        )}

        {messengerView === "conversation" && selectedConversationId && (
          <AnswelMessenger
            onClose={onClose}
            style={styles.tabContent}
            controlledView="conversation"
            activeConversationId={selectedConversationId}
            onConversationChange={setSelectedConversationId}
          />
        )}

        {messengerView === "article" && (
          <AnswelHelpCenter
            // onClose={onClose}
            style={styles.tabContent}
          />
        )}
      </View>

      {/* Tab Bar */}
      {messengerView === "tabs" && availableTabs.length > 1 && (
        <View
          style={[
            styles.tabBar,
            { backgroundColor: theme.surfaceColor, borderTopColor: theme.borderColor },
          ]}
        >
          {availableTabs
            // .filter((tab) => tab !== "home" || homeConfig?.enabled)
            .map((tab) => (
              <TouchableOpacity
                key={tab}
                style={styles.tab}
                onPress={() => setActiveTab(tab)}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === tab }}
              >
                {activeTab === tab && (
                  <View style={[styles.tabIndicator, { backgroundColor: theme.textColor }]} />
                )}
                <TabIcon name={tab} active={activeTab === tab} theme={theme} />
                <Text
                  style={[
                    styles.tabLabel,
                    { color: activeTab === tab ? theme.textColor : theme.textMuted },
                  ]}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.ml,
    minHeight: 60,
    paddingVertical: SPACING.lg,
    paddingLeft: SPACING.xl,
    paddingRight: SPACING.lg,
    borderBottomWidth: 1,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    fontSize: FONT_SIZES.body,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  headerSubtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginTop: SPACING.xxs,
  },
  headerSubtitle: {
    fontSize: FONT_SIZES.caption,
    flexShrink: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  content: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    padding: SPACING.sm,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    gap: 3,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.input,
  },
  tabIndicator: {
    position: "absolute",
    top: -7,
    left: "30%",
    right: "30%",
    height: 2,
    borderRadius: 2,
  },
  tabLabel: {
    fontSize: 11.5,
    fontWeight: "500",
  },
});
