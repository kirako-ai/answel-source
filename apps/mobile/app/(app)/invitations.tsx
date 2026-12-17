import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { Text } from "../../src/components/Themed";
import { createUseStyles, useTheme } from "../../src/theme";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "../../src/contexts/AuthContext";
import { useInvitationsConvex } from "../../src/hooks/convex/useAuthConvex";
import { getErrorMessage } from "../../src/utils/errorMessage";

// An invited account has no workspace until it accepts its invitation (#380). Once it belongs
// to a workspace, the navigation guard leaves this screen on its own.
export default function InvitationsScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { user, isAuthenticated, logout } = useAuth();
  const { pendingInvitations, acceptInvitation, createFirstWorkspace } =
    useInvitationsConvex(isAuthenticated);
  const [busyId, setBusyId] = useState<Id<"workspaceInvitations"> | "create" | null>(null);

  const handleAccept = async (invitationId: Id<"workspaceInvitations">) => {
    setBusyId(invitationId);
    try {
      await acceptInvitation({ invitationId });
    } catch (error) {
      Alert.alert(
        "Unable to join",
        getErrorMessage(error, "The invitation may have expired or been revoked.")
      );
      setBusyId(null);
    }
  };

  const handleCreate = async () => {
    setBusyId("create");
    try {
      await createFirstWorkspace({});
    } catch (error) {
      Alert.alert("Unable to create a workspace", getErrorMessage(error, "Try again."));
      setBusyId(null);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Join your team</Text>
      <Text style={styles.subtitle}>
        Signed in as {user?.email}. Accept an invitation sent to this address to open its workspace.
      </Text>

      {pendingInvitations === undefined ? (
        <ActivityIndicator color={theme.colors.accent} />
      ) : pendingInvitations.length > 0 ? (
        <View style={styles.card}>
          {pendingInvitations.map((invitation, index) => (
            <View key={invitation._id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.workspaceName}>
                    {invitation.workspaceName ?? "Workspace"}
                  </Text>
                  <Text style={styles.meta}>
                    {invitation.role}
                    {invitation.inviterName ? ` · invited by ${invitation.inviterName}` : ""}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.primaryButton, busyId !== null && styles.buttonDisabled]}
                  disabled={busyId !== null}
                  onPress={() => {
                    void handleAccept(invitation._id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Accept invitation to ${invitation.workspaceName ?? "workspace"}`}
                >
                  <Text style={styles.primaryButtonText}>
                    {busyId === invitation._id ? "Joining..." : "Accept"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <>
          <Text style={styles.subtitle}>
            No pending invitation for this address. Ask your team for a new one, or start your own
            workspace.
          </Text>
          <TouchableOpacity
            style={[styles.primaryButton, busyId !== null && styles.buttonDisabled]}
            disabled={busyId !== null}
            onPress={() => {
              void handleCreate();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>
              {busyId === "create" ? "Creating..." : "Create my own workspace"}
            </Text>
          </TouchableOpacity>
        </>
      )}

      <TouchableOpacity
        style={styles.secondaryButton}
        onPress={() => {
          void logout();
        }}
        accessibilityRole="button"
      >
        <Text style={styles.secondaryButtonText}>Sign out</Text>
      </TouchableOpacity>

      {/* Required by the App Store and Google Play, even before joining a workspace (#486) */}
      <TouchableOpacity
        style={styles.deleteAccountButton}
        onPress={() => router.push("/(app)/delete-account" as never)}
        accessibilityRole="button"
      >
        <Text style={styles.deleteAccountText}>Delete account</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  content: {
    padding: 16,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: "500",
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: t.colors.textMuted,
  },
  card: {
    backgroundColor: t.colors.bg,
    borderRadius: t.radii.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowText: {
    flex: 1,
    gap: 4,
  },
  workspaceName: {
    fontSize: 16,
    fontWeight: "600",
  },
  meta: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    color: t.colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.88,
  },
  divider: {
    height: 1,
    backgroundColor: t.colors.border,
    marginLeft: 14,
  },
  primaryButton: {
    backgroundColor: t.colors.accent,
    borderRadius: t.radii.button,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
  },
  primaryButtonText: {
    color: t.colors.accentFg,
    fontSize: 15,
    fontWeight: "600",
  },
  secondaryButton: {
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryButtonText: {
    fontSize: 15,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  deleteAccountButton: {
    paddingVertical: 12,
    alignItems: "center",
  },
  deleteAccountText: {
    fontSize: 15,
    color: t.colors.statusError,
  },
}));
