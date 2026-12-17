import { useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { router } from "expo-router";
import { Text, TextInput } from "../../src/components/Themed";
import { createUseStyles, useTheme } from "../../src/theme";
import { useAuth } from "../../src/contexts/AuthContext";
import { useAccountDeletionConvex } from "../../src/hooks/convex/useAccountDeletionConvex";
import { getErrorMessage } from "../../src/utils/errorMessage";
import {
  describeWorkspaceOutcome,
  isDeletionConfirmed,
  workspacesDeletedWithAccount,
  type DeletionCandidate,
  type DeletionPlanWorkspace,
} from "../../src/utils/accountDeletion";
import { createSubmitLock, runWithSubmitLock } from "../../src/utils/submitLock";

// Deletion of the signed-in account, required by the App Store and Google Play (#36)
export default function DeleteAccountScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { isAuthenticated, logout } = useAuth();
  const [typedEmail, setTypedEmail] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  // Stops reading the plan while the account goes: the query fails once it is deleted
  const { plan, deleteMyAccount, transferOwnership, updateRole } = useAccountDeletionConvex(
    isAuthenticated && !isDeleting
  );
  const submitLockRef = useRef(createSubmitLock());

  const handOver = (workspace: DeletionPlanWorkspace, candidate: DeletionCandidate) => {
    const who = candidate.name || candidate.email || "this member";
    const transfer = workspace.outcome === "transfer_ownership";
    Alert.alert(
      transfer ? "Transfer ownership" : "Make admin",
      transfer
        ? `Make ${who} the owner of ${workspace.name}? You become an admin.`
        : `Make ${who} an admin of ${workspace.name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: transfer ? "Transfer" : "Make Admin",
          onPress: async () => {
            try {
              if (transfer) {
                await transferOwnership({
                  workspaceId: workspace.workspaceId,
                  newOwnerId: candidate.userId,
                });
              } else {
                await updateRole({ membershipId: candidate.membershipId, role: "admin" });
              }
            } catch (error) {
              Alert.alert("Error", getErrorMessage(error, "Failed to update the workspace"));
            }
          },
        },
      ]
    );
  };

  const handleDelete = () => {
    if (!plan || !isDeletionConfirmed(plan, typedEmail)) return;
    const deleted = workspacesDeletedWithAccount(plan);
    Alert.alert(
      "Delete your account?",
      deleted.length > 0
        ? `Your account and ${deleted.length} workspace${deleted.length === 1 ? "" : "s"} will be deleted. This cannot be undone.`
        : "Your account will be deleted. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void runWithSubmitLock(submitLockRef.current, async () => {
              setIsDeleting(true);
              try {
                await deleteMyAccount({ confirmEmail: typedEmail, deleteWorkspaceIds: deleted });
              } catch (error) {
                setIsDeleting(false);
                Alert.alert("Error", getErrorMessage(error, "Failed to delete your account"));
                return;
              }
              try {
                await logout();
              } catch (error) {
                console.warn("Sign-out after account deletion failed", error);
              }
              router.replace("/(auth)/login");
            });
          },
        },
      ]
    );
  };

  if (plan === undefined) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  const confirmed = isDeletionConfirmed(plan, typedEmail);

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>
        Deleting your account removes your profile, sign-in methods, devices and notification
        settings. It cannot be undone.
        {plan.workspaces.length > 0 ? " Workspaces are handled as follows." : ""}
      </Text>

      {plan.workspaces.map((workspace) => (
        <View key={workspace.workspaceId} style={styles.card}>
          <Text style={styles.workspaceName}>{workspace.name}</Text>
          <Text style={styles.outcome}>{describeWorkspaceOutcome(workspace)}</Text>
          {workspace.candidates.map((candidate) => (
            <TouchableOpacity
              key={candidate.membershipId}
              style={styles.candidateRow}
              onPress={() => handOver(workspace, candidate)}
              accessibilityRole="button"
            >
              <View style={styles.candidateInfo}>
                <Text style={styles.candidateName}>{candidate.name || candidate.email}</Text>
                <Text style={styles.candidateRole}>{candidate.role}</Text>
              </View>
              <Text style={styles.candidateAction}>
                {workspace.outcome === "transfer_ownership" ? "Make owner" : "Make admin"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ))}

      {plan.canDelete ? (
        <View style={styles.confirm}>
          <Text style={styles.label}>Type your email address to confirm</Text>
          <TextInput
            style={styles.input}
            value={typedEmail}
            onChangeText={setTypedEmail}
            placeholder={plan.email ?? "Email"}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
          <TouchableOpacity
            style={[styles.deleteButton, (!confirmed || isDeleting) && styles.deleteDisabled]}
            onPress={handleDelete}
            disabled={!confirmed || isDeleting}
            accessibilityRole="button"
          >
            {isDeleting ? (
              <ActivityIndicator color={theme.colors.statusError} />
            ) : (
              <Text style={styles.deleteText}>Delete my account</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.blocked}>
          Hand over the workspaces above, then come back here to delete your account.
        </Text>
      )}
    </ScrollView>
  );
}

const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
    padding: 16,
  },
  loading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: t.colors.bg,
  },
  intro: {
    fontSize: 15,
    color: t.colors.textMuted,
    marginBottom: 16,
    lineHeight: 21,
  },
  card: {
    borderRadius: t.radii.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    padding: 16,
    marginBottom: 12,
  },
  workspaceName: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 6,
  },
  outcome: {
    fontSize: 14,
    color: t.colors.textMuted,
    lineHeight: 20,
  },
  candidateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: t.colors.border,
  },
  candidateInfo: {
    flex: 1,
  },
  candidateName: {
    fontSize: 15,
  },
  candidateRole: {
    fontSize: 12,
    color: t.colors.textMuted,
  },
  candidateAction: {
    fontSize: 14,
    color: t.colors.accent,
    fontWeight: "600",
  },
  confirm: {
    marginTop: 12,
    gap: 12,
  },
  label: {
    fontSize: 14,
    color: t.colors.textMuted,
  },
  input: {
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    borderRadius: t.radii.input,
    padding: 14,
    fontSize: 16,
  },
  // Destructive action: outlined, error-coloured text, as Logout in the settings
  deleteButton: {
    backgroundColor: t.colors.bg,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    padding: 16,
    alignItems: "center",
  },
  deleteDisabled: {
    opacity: 0.5,
  },
  deleteText: {
    color: t.colors.statusError,
    fontSize: 16,
    fontWeight: "600",
  },
  blocked: {
    marginTop: 12,
    fontSize: 14,
    color: t.colors.textMuted,
  },
}));
