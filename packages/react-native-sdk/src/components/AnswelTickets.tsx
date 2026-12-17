import React from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { ticketSubjectForVisitor, type WidgetLanguage } from "@answel/types";
import { useTickets, type TicketData, type TicketStatus } from "../hooks/useTickets";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { useTicketLanguage } from "../hooks/useTicketLanguage";
import type { AnswelTheme } from "../hooks/useMessengerSettings";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { Icon } from "./icons";
import { Badge, EmptyState, Label, PillButton, ticketStatusColor } from "./ui";

interface AnswelTicketsProps {
  onTicketPress?: (ticket: TicketData) => void;
  onCreatePress?: () => void;
  emptyMessage?: string;
  showCreateButton?: boolean;
  style?: object;
}

const STATUS_LABELS: Record<TicketStatus, string> = {
  submitted: "Submitted",
  in_progress: "In Progress",
  waiting_on_customer: "Waiting on You",
  resolved: "Resolved",
};

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return "Today";
  } else if (diffDays === 1) {
    return "Yesterday";
  } else if (diffDays < 7) {
    return `${diffDays} days ago`;
  } else {
    return date.toLocaleDateString();
  }
}

function TicketItem({
  ticket,
  onPress,
  theme,
  language,
}: {
  ticket: TicketData;
  onPress?: (ticket: TicketData) => void;
  theme: AnswelTheme;
  language: WidgetLanguage;
}) {
  return (
    <TouchableOpacity
      style={[styles.ticketItem, { backgroundColor: theme.cardColor, borderColor: theme.borderColor }]}
      onPress={() => onPress?.(ticket)}
      activeOpacity={0.7}
    >
      <View style={styles.ticketHeader}>
        <Text style={[styles.ticketSubject, { color: theme.textColor }]} numberOfLines={1}>
          {ticketSubjectForVisitor(ticket, language)}
        </Text>
        <Icon name="chevron-right" color={theme.textMuted} size={16} />
      </View>
      {ticket.description && (
        <Text style={[styles.ticketDescription, { color: theme.textMuted }]} numberOfLines={2}>
          {ticket.description}
        </Text>
      )}
      <View style={styles.ticketFooter}>
        <Badge
          label={STATUS_LABELS[ticket.status]}
          color={ticketStatusColor(theme, ticket.status)}
          dot
        />
        <Label theme={theme}>Updated {formatDate(ticket.updatedAt)}</Label>
      </View>
    </TouchableOpacity>
  );
}

export function AnswelTickets({
  onTicketPress,
  onCreatePress,
  showCreateButton = false,
  style,
}: AnswelTicketsProps) {
  const { tickets, isLoading } = useTickets();
  const { theme } = useMessengerSettings();
  const language = useTicketLanguage();

  if (isLoading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: theme.surfaceColor }, style]}>
        <ActivityIndicator size="small" color={theme.textMuted} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surfaceColor }, style]}>
      {showCreateButton && (
        <PillButton
          title="Create New Ticket"
          theme={theme}
          onPress={onCreatePress}
          icon="plus"
          iconPosition="start"
          block
          style={styles.createButton}
        />
      )}

      {tickets.length === 0 ? (
        <EmptyState
          theme={theme}
          icon="ticket"
          title="No tickets yet"
          description="Tickets created by Support will appear here."
        />
      ) : (
        <FlatList
          data={tickets}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => (
            <TicketItem ticket={item} onPress={onTicketPress} theme={theme} language={language} />
          )}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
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
  createButton: {
    marginHorizontal: SPACING.xl,
    marginTop: SPACING.xxl,
    marginBottom: SPACING.xs,
  },
  listContent: {
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  ticketItem: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  ticketHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
  },
  ticketSubject: {
    flex: 1,
    fontSize: FONT_SIZES.body,
    fontWeight: "600",
  },
  ticketDescription: {
    fontSize: FONT_SIZES.small,
    lineHeight: 19,
  },
  ticketFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
});
