import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import type { Id } from "@answel/convex/dataModel";
import type { TicketPriority } from "../hooks/useTickets";
import { sdkMutationRef, useSdkMutation } from "../internal/convex";
import { hasVisitorWorkspaceTransport } from "../internal/runtime";
import { useSdkTransportContext } from "../internal/answelContext";
import { withAlpha } from "../theme/contrast";
import { FONT_SIZES, RADII, SPACING } from "../theme/tokens";
import { Label, PillButton, uiStyles } from "./ui";

const CREATE_TICKET_REF = sdkMutationRef("tickets:create");

interface AnswelTicketCreateProps {
  onSuccess?: (ticketId: Id<"tickets">) => void;
  onCancel?: () => void;
  style?: object;
}

const PRIORITIES: { value: TicketPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

export function AnswelTicketCreate({ onSuccess, onCancel, style }: AnswelTicketCreateProps) {
  const { theme } = useMessengerSettings();
  const transport = useSdkTransportContext();
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("normal");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createTicketMutation = useSdkMutation<Record<string, unknown>, Id<"tickets">>(
    CREATE_TICKET_REF
  );

  const handleSubmit = async () => {
    if (!subject.trim()) {
      setError("Please enter a subject");
      return;
    }

    if (!hasVisitorWorkspaceTransport(transport)) {
      setError("Not authenticated");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const ticketId = await createTicketMutation({
        workspaceId: transport.workspaceId,
        visitorId: transport.visitorId,
        sessionToken: transport.sessionToken,
        subject: subject.trim(),
        description: description.trim() || undefined,
        priority,
      });

      onSuccess?.(ticketId);
    } catch (err) {
      console.error("[AnswelTicketCreate] Failed to create ticket:", err);
      setError("Failed to create ticket. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputStyle = [
    uiStyles.input,
    {
      backgroundColor: theme.surfaceColor,
      borderColor: theme.borderStrongColor,
      color: theme.textColor,
    },
  ];

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.surfaceColor }, style]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.title, { color: theme.textColor }]}>Create New Ticket</Text>

        {error && (
          <View
            style={[
              styles.errorContainer,
              {
                borderColor: withAlpha(theme.statusErrorColor, 0.35),
                backgroundColor: withAlpha(theme.statusErrorColor, 0.08),
              },
            ]}
          >
            <Text style={[styles.errorText, { color: theme.statusErrorColor }]}>{error}</Text>
          </View>
        )}

        <View style={styles.field}>
          <Label theme={theme}>Subject *</Label>
          <TextInput
            style={inputStyle}
            value={subject}
            onChangeText={setSubject}
            placeholder="Brief summary of your issue"
            placeholderTextColor={theme.textMuted}
            maxLength={200}
            autoFocus
          />
        </View>

        <View style={styles.field}>
          <Label theme={theme}>Description</Label>
          <TextInput
            style={[inputStyle, styles.textArea]}
            value={description}
            onChangeText={setDescription}
            placeholder="Provide more details about your issue..."
            placeholderTextColor={theme.textMuted}
            multiline
            numberOfLines={5}
            maxLength={2000}
            textAlignVertical="top"
          />
        </View>

        <View style={styles.field}>
          <Label theme={theme}>Priority</Label>
          <View style={styles.priorityContainer}>
            {PRIORITIES.map((p) => {
              const selected = priority === p.value;
              return (
                <TouchableOpacity
                  key={p.value}
                  style={[
                    styles.priorityButton,
                    selected
                      ? { backgroundColor: theme.primaryColor, borderColor: theme.primaryColor }
                      : { backgroundColor: theme.surfaceColor, borderColor: theme.borderStrongColor },
                  ]}
                  onPress={() => setPriority(p.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[
                      styles.priorityButtonText,
                      { color: selected ? theme.textOnPrimary : theme.textColor },
                    ]}
                  >
                    {p.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          { backgroundColor: theme.surfaceColor, borderTopColor: theme.borderColor },
        ]}
      >
        {onCancel && (
          <PillButton
            title="Cancel"
            theme={theme}
            variant="ghost"
            onPress={onCancel}
            disabled={isSubmitting}
            style={styles.cancelButton}
          />
        )}
        <PillButton
          title="Create Ticket"
          theme={theme}
          onPress={handleSubmit}
          disabled={!subject.trim()}
          loading={isSubmitting}
          style={styles.submitButton}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.xxl,
  },
  title: {
    fontSize: FONT_SIZES.title,
    fontWeight: "600",
    letterSpacing: -0.2,
    marginBottom: SPACING.xxl,
  },
  errorContainer: {
    borderWidth: 1,
    borderRadius: RADII.input,
    padding: SPACING.lg,
    marginBottom: SPACING.xxl,
  },
  errorText: {
    fontSize: FONT_SIZES.small,
  },
  field: {
    marginBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  textArea: {
    minHeight: 120,
  },
  priorityContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  priorityButton: {
    height: 34,
    paddingHorizontal: SPACING.xl,
    justifyContent: "center",
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  priorityButtonText: {
    fontSize: FONT_SIZES.small,
    fontWeight: "500",
  },
  footer: {
    flexDirection: "row",
    padding: SPACING.xl,
    borderTopWidth: 1,
    gap: SPACING.lg,
  },
  cancelButton: {
    flex: 1,
  },
  submitButton: {
    flex: 2,
  },
});
