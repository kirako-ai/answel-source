import React from "react";
import { View, Text, TextInput, TouchableOpacity, FlatList } from "react-native";
import type { AnswelTheme } from "../../hooks/useMessengerSettings";
import { Icon } from "../icons";
import { Badge, Label, PillButton } from "../ui";
import { messengerStyles } from "./styles";

interface ConversationMessage {
  _id: string;
  _creationTime: number;
  senderType: "visitor" | string;
  content: string;
}

interface ConversationDetailViewProps {
  messages: ConversationMessage[];
  isLoading: boolean;
  primaryColor: string;
  theme: AnswelTheme;
  inputValue: string;
  onInputChange: (value: string) => void;
  onSend: () => Promise<void>;
  emailInput: string;
  onEmailChange: (value: string) => void;
  showEmailCapture: boolean;
  onEmailSubmit: () => Promise<void>;
  onEmailDismiss: () => void;
  isValidEmail: (email: string) => boolean;
  flatListRef: React.RefObject<FlatList | null>;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ConversationDetailView({
  messages,
  isLoading,
  theme,
  inputValue,
  onInputChange,
  onSend,
  emailInput,
  onEmailChange,
  showEmailCapture,
  onEmailSubmit,
  // onEmailDismiss,
  isValidEmail,
  flatListRef,
}: ConversationDetailViewProps) {
  const canSend = inputValue.trim().length > 0;
  return (
    <View style={[messengerStyles.detailContainer, { backgroundColor: theme.surfaceColor }]}>
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item._id}
        style={messengerStyles.messageList}
        contentContainerStyle={messengerStyles.messageListContent}
        renderItem={({ item }) => {
          const isVisitor = item.senderType === "visitor";
          const isAI = item.senderType === "bot";
          return (
            <View
              style={[
                messengerStyles.messageRow,
                isVisitor ? messengerStyles.userMessageRow : messengerStyles.agentMessageRow,
              ]}
            >
              {isAI && (
                <View style={messengerStyles.messageMeta}>
                  <Badge label="AI" color={theme.accentColor} />
                </View>
              )}
              <View
                style={[
                  messengerStyles.messageBubble,
                  isVisitor
                    ? [messengerStyles.userMessage, { backgroundColor: theme.primaryColor }]
                    : [
                        messengerStyles.agentMessage,
                        { backgroundColor: theme.mutedColor, borderColor: theme.borderColor },
                      ],
                ]}
              >
                <Text
                  style={[
                    messengerStyles.messageText,
                    { color: isVisitor ? theme.textOnPrimary : theme.textColor },
                  ]}
                >
                  {item.content}
                </Text>
              </View>
              <Label theme={theme}>{formatTime(item._creationTime)}</Label>
            </View>
          );
        }}
        ListEmptyComponent={
          isLoading ? (
            <Text style={[messengerStyles.loadingText, { color: theme.textMuted }]}>
              Loading messages...
            </Text>
          ) : (
            <View style={[messengerStyles.messageRow, messengerStyles.agentMessageRow]}>
              <View
                style={[
                  messengerStyles.messageBubble,
                  messengerStyles.agentMessage,
                  { backgroundColor: theme.mutedColor, borderColor: theme.borderColor },
                ]}
              >
                <Text style={[messengerStyles.messageText, { color: theme.textColor }]}>
                  Hi! How can we help you today?
                </Text>
              </View>
            </View>
          )
        }
      />

      {showEmailCapture && (
        <View
          style={[
            messengerStyles.emailCaptureContainer,
            { backgroundColor: theme.cardColor, borderColor: theme.borderColor },
          ]}
        >
          <Text style={[messengerStyles.emailCaptureText, { color: theme.textMuted }]}>
            Get notified when we reply:
          </Text>
          <View style={messengerStyles.emailCaptureRow}>
            <TextInput
              style={[
                messengerStyles.emailInput,
                {
                  backgroundColor: theme.surfaceColor,
                  borderColor: theme.borderStrongColor,
                  color: theme.textColor,
                },
              ]}
              value={emailInput}
              onChangeText={onEmailChange}
              placeholder="Enter your email..."
              placeholderTextColor={theme.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <PillButton
              title="Save"
              theme={theme}
              onPress={onEmailSubmit}
              disabled={!isValidEmail(emailInput)}
              height={36}
            />
          </View>
          {/* <TouchableOpacity onPress={onEmailDismiss} style={messengerStyles.emailSkipButton}>
            <Text style={[messengerStyles.emailSkipText, { color: theme.textMuted }]}>Skip</Text>
          </TouchableOpacity> */}
        </View>
      )}

      <View
        style={[
          messengerStyles.composer,
          { borderColor: theme.borderStrongColor, backgroundColor: theme.cardColor },
        ]}
      >
        <TextInput
          style={[messengerStyles.input, { color: theme.textColor }]}
          value={inputValue}
          onChangeText={onInputChange}
          placeholder="Type a message..."
          placeholderTextColor={theme.textMuted}
          multiline
          maxLength={2000}
        />
        <TouchableOpacity
          onPress={onSend}
          style={[
            messengerStyles.sendButton,
            { backgroundColor: theme.primaryColor, opacity: canSend ? 1 : 0.5 },
          ]}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Send"
        >
          <Icon name="arrow-up" color={theme.textOnPrimary} size={16} />
        </TouchableOpacity>
      </View>
    </View>
  );
}
