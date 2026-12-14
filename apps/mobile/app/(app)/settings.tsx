import { View, TouchableOpacity, Alert, Switch, ScrollView, Modal } from "react-native";
import { Text, TextInput } from "../../src/components/Themed";
import { THEME_PREFERENCES, createUseStyles, useTheme, useThemePreference } from "../../src/theme";
import type { ThemePreference } from "../../src/theme";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { useAuth } from "../../src/contexts/AuthContext";
import { getErrorMessage } from "../../src/utils/errorMessage";
import { useNotifications } from "../../src/contexts/NotificationContext";
import { useSettingsConvex } from "../../src/hooks/convex/useSettingsConvex";
import { PRIVACY_POLICY_URL, TERMS_OF_SERVICE_URL } from "../../src/utils/legalLinks";
import { useEffect, useState } from "react";
import type { Id } from "@answel/convex/dataModel";

const THEME_LABELS: Record<ThemePreference, string> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};

export default function SettingsScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { preference: themePreference, setPreference: setThemePreference } = useThemePreference();
  const { user, logout, workspaces, activeWorkspace, activeWorkspaceId, switchWorkspace } =
    useAuth();
  const {
    devicePushToken,
    registrationStatus,
    lastError: pushRegistrationError,
  } = useNotifications();
  const [notificationsMuted, setNotificationsMuted] = useState(false);
  const [newOrigin, setNewOrigin] = useState("");
  const [inviteModalVisible, setInviteModalVisible] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "agent">("agent");
  const [isInviting, setIsInviting] = useState(false);
  const [signupMode, setSignupMode] = useState<"invite-only" | "domain-allowlist">("invite-only");
  const [allowedDomains, setAllowedDomains] = useState("");
  const [isSavingSignup, setIsSavingSignup] = useState(false);
  const [signupModalVisible, setSignupModalVisible] = useState(false);
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false);
  const [pendingWorkspaceId, setPendingWorkspaceId] = useState<Id<"workspaces"> | null>(null);
  const {
    myNotificationPreferences,
    workspace,
    members,
    pushTokens,
    updateAllowedOrigins,
    inviteToWorkspace,
    updateRole,
    removeMember,
    updateSignupSettings,
    updateMyNotificationPreferences,
  } = useSettingsConvex({
    workspaceId: activeWorkspaceId,
    userId: user?._id,
  });

  const isAdmin = activeWorkspace?.role === "admin" || activeWorkspace?.role === "owner";

  useEffect(() => {
    if (myNotificationPreferences) {
      setNotificationsMuted(myNotificationPreferences.muted);
    }
  }, [myNotificationPreferences]);

  const handleSaveSignupSettings = async () => {
    if (!activeWorkspaceId) return;
    setIsSavingSignup(true);
    try {
      const domains = allowedDomains
        .split(",")
        .map((d) => d.trim().toLowerCase())
        .filter((d) => d.length > 0);

      await updateSignupSettings({
        workspaceId: activeWorkspaceId,
        signupMode,
        allowedDomains: signupMode === "domain-allowlist" ? domains : [],
      });
      Alert.alert("Success", "Signup settings saved!");
      setSignupModalVisible(false);
    } catch (err) {
      Alert.alert("Error", getErrorMessage(err, "Failed to save signup settings"));
    } finally {
      setIsSavingSignup(false);
    }
  };

  const handleAddOrigin = async () => {
    if (!newOrigin.trim() || !activeWorkspaceId) return;
    const currentOrigins = workspace?.allowedOrigins || [];
    if (currentOrigins.includes(newOrigin.trim())) {
      Alert.alert("Already exists", "This origin is already in the list.");
      return;
    }
    try {
      await updateAllowedOrigins({
        workspaceId: activeWorkspaceId,
        allowedOrigins: [...currentOrigins, newOrigin.trim()],
      });
      setNewOrigin("");
    } catch (error) {
      console.error("Failed to add origin:", error);
      Alert.alert("Error", "Failed to add origin.");
    }
  };

  const handleRemoveOrigin = (origin: string) => {
    if (!activeWorkspaceId) return;
    Alert.alert("Remove Origin", `Remove ${origin} from allowed origins?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          const currentOrigins = workspace?.allowedOrigins || [];
          try {
            await updateAllowedOrigins({
              workspaceId: activeWorkspaceId,
              allowedOrigins: currentOrigins.filter((o: string) => o !== origin),
            });
          } catch (error) {
            console.error("Failed to remove origin:", error);
          }
        },
      },
    ]);
  };

  const handleLogout = () => {
    Alert.alert("Logout", "Are you sure you want to logout?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          try {
            await logout();
          } catch (error) {
            console.error("Logout error:", error);
          }
        },
      },
    ]);
  };

  const openLegalPage = (url: string) => {
    WebBrowser.openBrowserAsync(url).catch((error: unknown) => {
      Alert.alert("Error", getErrorMessage(error, "Could not open the page"));
    });
  };

  const handleOpenOnboardingGuide = () => {
    router.push("/(app)/onboarding" as never);
  };

  const handleInvite = async () => {
    if (
      // !token ||
      !activeWorkspaceId ||
      !inviteEmail.trim()
    )
      return;

    setIsInviting(true);
    try {
      const result = await inviteToWorkspace({
        // token,
        workspaceId: activeWorkspaceId,
        email: inviteEmail.trim().toLowerCase(),
        role: inviteRole,
        baseUrl: "https://app.answel.com",
      });

      if (result.status === "added") {
        Alert.alert("Success", "User added to workspace!");
      } else {
        Alert.alert("Success", "Invitation sent!");
      }
      setInviteEmail("");
      setInviteRole("agent");
      setInviteModalVisible(false);
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Failed to invite user"));
    } finally {
      setIsInviting(false);
    }
  };

  const handleSwitchWorkspace = async (workspaceId: Id<"workspaces">) => {
    if (workspaceId === activeWorkspaceId || isSwitchingWorkspace) {
      return;
    }

    setIsSwitchingWorkspace(true);
    setPendingWorkspaceId(workspaceId);
    try {
      await switchWorkspace(workspaceId);
    } catch (error) {
      Alert.alert("Error", getErrorMessage(error, "Failed to switch workspace"));
    } finally {
      setPendingWorkspaceId(null);
      setIsSwitchingWorkspace(false);
    }
  };

  const handleRoleChange = (
    membershipId: Id<"workspaceMembers">,
    memberName: string,
    currentRole: "admin" | "agent" | "owner" | "viewer"
  ) => {
    // if (!token) return;

    Alert.alert("Change Role", `Change ${memberName}'s role?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: currentRole === "admin" ? "Make Agent" : "Make Admin",
        onPress: async () => {
          try {
            await updateRole({
              // token,
              membershipId,
              role: currentRole === "admin" ? "agent" : "admin",
            });
          } catch (error) {
            Alert.alert("Error", getErrorMessage(error, "Failed to update role"));
          }
        },
      },
    ]);
  };

  const handleToggleNotificationsMuted = async (nextValue: boolean) => {
    if (!activeWorkspaceId) {
      setNotificationsMuted(nextValue);
      return;
    }

    setNotificationsMuted(nextValue);
    try {
      await updateMyNotificationPreferences({
        workspaceId: activeWorkspaceId,
        muted: nextValue,
      });
    } catch (error) {
      setNotificationsMuted(!nextValue);
      Alert.alert("Error", getErrorMessage(error, "Failed to update notification preference"));
    }
  };

  const handleRemoveMember = (membershipId: Id<"workspaceMembers">, memberName: string) => {
    // if (!token) return;

    Alert.alert("Remove Member", `Remove ${memberName} from this workspace?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await removeMember({
              //token,
              membershipId,
            });
          } catch (error) {
            Alert.alert("Error", getErrorMessage(error, "Failed to remove member"));
          }
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>Name</Text>
            <Text style={styles.value}>{user?.name || "Not set"}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>Email</Text>
            <Text style={styles.value}>{user?.email}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>Role</Text>
            <Text style={styles.value}>{activeWorkspace?.role ?? user?.role}</Text>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Appearance</Text>
        <View style={styles.card}>
          <View style={styles.themeSelector}>
            {THEME_PREFERENCES.map((option) => (
              <TouchableOpacity
                key={option}
                style={[styles.roleOption, themePreference === option && styles.roleOptionSelected]}
                onPress={() => setThemePreference(option)}
                accessibilityRole="button"
                accessibilityState={{ selected: themePreference === option }}
              >
                <Text
                  style={[
                    styles.roleOptionText,
                    themePreference === option && styles.roleOptionTextSelected,
                  ]}
                >
                  {THEME_LABELS[option]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Notifications</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>Mute all notifications</Text>
            <Switch
              value={notificationsMuted}
              onValueChange={(value) => {
                void handleToggleNotificationsMuted(value);
              }}
              trackColor={{ false: theme.colors.borderStrong, true: theme.colors.accent }}
              thumbColor={theme.colors.bg}
              ios_backgroundColor={theme.colors.borderStrong}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>Push registration</Text>
            <Text style={styles.value}>{registrationStatus}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>Registered tokens</Text>
            <Text style={styles.value}>{pushTokens ? String(pushTokens.length) : "..."}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Text style={styles.label}>Device token</Text>
            <Text style={styles.value} numberOfLines={1}>
              {devicePushToken ? `${devicePushToken.slice(0, 24)}...` : "Not available"}
            </Text>
          </View>
          {pushRegistrationError ? (
            <>
              <View style={styles.divider} />
              <View style={styles.row}>
                <Text style={styles.label}>Push error</Text>
                <Text style={styles.value} numberOfLines={2}>
                  {pushRegistrationError}
                </Text>
              </View>
            </>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Workspace</Text>
        <View style={styles.card}>
          {workspaces.length > 0 && (
            <>
              <View style={styles.row}>
                <Text style={styles.label}>Name</Text>
                <Text style={styles.value}>{activeWorkspace?.name ?? "Unavailable"}</Text>
              </View>
              <View style={styles.divider} />
            </>
          )}
          <TouchableOpacity
            style={styles.row}
            onPress={async () => {
              if (activeWorkspaceId) {
                await Clipboard.setStringAsync(activeWorkspaceId);
                Alert.alert(
                  "Copied!",
                  "Workspace ID copied to clipboard.\n\nUse this in your widget configuration."
                );
              }
            }}
          >
            <View style={styles.workspaceIdContainer}>
              <Text style={styles.label}>Workspace ID</Text>
              <Text style={styles.workspaceIdHint}>Tap to copy for widget setup</Text>
            </View>
            <Text style={styles.workspaceIdValue} numberOfLines={1}>
              {activeWorkspaceId ? `${activeWorkspaceId.slice(0, 8)}...` : "N/A"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {workspaces.length > 1 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Workspace Switcher</Text>
          <View style={styles.card}>
            {workspaces.map((workspaceOption, index) => (
              <View key={workspaceOption._id}>
                {index > 0 && <View style={styles.divider} />}
                <TouchableOpacity
                  style={styles.row}
                  onPress={() => void handleSwitchWorkspace(workspaceOption._id)}
                  disabled={isSwitchingWorkspace || workspaceOption._id === activeWorkspaceId}
                >
                  <Text style={styles.label}>{workspaceOption.name}</Text>
                  <Text
                    style={[
                      styles.workspaceStatusText,
                      workspaceOption._id === activeWorkspaceId && styles.workspaceStatusTextActive,
                    ]}
                  >
                    {workspaceOption._id === activeWorkspaceId
                      ? "Active"
                      : pendingWorkspaceId === workspaceOption._id
                        ? "Switching..."
                        : "Switch"}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Allowed Origins</Text>
        <Text style={styles.sectionHint}>
          Restrict which websites can use your widget. Leave empty to allow all.
        </Text>
        <View style={styles.card}>
          {workspace?.allowedOrigins && workspace.allowedOrigins.length > 0 ? (
            workspace.allowedOrigins.map((origin, index) => (
              <View key={origin}>
                {index > 0 && <View style={styles.divider} />}
                <View style={styles.originRow}>
                  <Text style={styles.originText} numberOfLines={1}>
                    {origin}
                  </Text>
                  <TouchableOpacity onPress={() => handleRemoveOrigin(origin)}>
                    <Text style={styles.removeOriginText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.row}>
              <Text style={styles.emptyText}>No restrictions (all origins allowed)</Text>
            </View>
          )}
          <View style={styles.divider} />
          <View style={styles.addOriginRow}>
            <TextInput
              style={styles.originInput}
              value={newOrigin}
              onChangeText={setNewOrigin}
              placeholder="https://example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <TouchableOpacity style={styles.addButton} onPress={handleAddOrigin}>
              <Text style={styles.addButtonText}>Add</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Team Members</Text>
        <View style={styles.card}>
          {members && members.length > 0 ? (
            members.map((member, index) => (
              <View key={member._id}>
                {index > 0 && <View style={styles.divider} />}
                <View style={styles.memberRow}>
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName}>{member.name || member.email}</Text>
                    <Text style={styles.memberEmail}>{member.email}</Text>
                  </View>
                  <View style={styles.memberActions}>
                    <TouchableOpacity
                      style={[styles.roleBadge, member.role === "admin" && styles.adminBadge]}
                      onPress={() =>
                        isAdmin &&
                        member.userId !== user?._id &&
                        handleRoleChange(
                          member._id,
                          (member.name || member.email) ?? "",
                          member.role
                        )
                      }
                      disabled={!isAdmin || member.userId === user?._id}
                    >
                      <Text style={[styles.roleText, member.role === "admin" && styles.adminText]}>
                        {member.role}
                      </Text>
                    </TouchableOpacity>
                    {isAdmin && member.userId !== user?._id && (
                      <TouchableOpacity
                        style={styles.removeButton}
                        onPress={() =>
                          handleRemoveMember(member._id, (member.name || member.email) ?? "")
                        }
                      >
                        <Text style={styles.removeButtonText}>×</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            ))
          ) : (
            <View style={styles.row}>
              <Text style={styles.emptyText}>No team members</Text>
            </View>
          )}
          {isAdmin && (
            <>
              <View style={styles.divider} />
              <TouchableOpacity
                style={styles.inviteRow}
                onPress={() => setInviteModalVisible(true)}
              >
                <Text style={styles.inviteButtonText}>+ Invite Team Member</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      {/* Invite Modal */}
      <Modal
        visible={inviteModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setInviteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Invite Team Member</Text>
            <TextInput
              style={styles.modalInput}
              value={inviteEmail}
              onChangeText={setInviteEmail}
              placeholder="colleague@example.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
            />
            <View style={styles.roleSelector}>
              <TouchableOpacity
                style={[styles.roleOption, inviteRole === "agent" && styles.roleOptionSelected]}
                onPress={() => setInviteRole("agent")}
              >
                <Text
                  style={[
                    styles.roleOptionText,
                    inviteRole === "agent" && styles.roleOptionTextSelected,
                  ]}
                >
                  Agent
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.roleOption, inviteRole === "admin" && styles.roleOptionSelected]}
                onPress={() => setInviteRole("admin")}
              >
                <Text
                  style={[
                    styles.roleOptionText,
                    inviteRole === "admin" && styles.roleOptionTextSelected,
                  ]}
                >
                  Admin
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setInviteModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalInviteButton, isInviting && styles.modalButtonDisabled]}
                onPress={handleInvite}
                disabled={isInviting || !inviteEmail.trim()}
              >
                <Text style={styles.modalInviteText}>
                  {isInviting ? "Sending..." : "Send Invite"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Signup Settings Modal */}
      <Modal
        visible={signupModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSignupModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Signup Settings</Text>
            <Text style={styles.sectionHint}>Control how new users can join this workspace.</Text>

            <View style={styles.roleSelector}>
              <TouchableOpacity
                style={[
                  styles.roleOption,
                  signupMode === "invite-only" && styles.roleOptionSelected,
                ]}
                onPress={() => setSignupMode("invite-only")}
              >
                <Text
                  style={[
                    styles.roleOptionText,
                    signupMode === "invite-only" && styles.roleOptionTextSelected,
                  ]}
                >
                  Invite Only
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.roleOption,
                  signupMode === "domain-allowlist" && styles.roleOptionSelected,
                ]}
                onPress={() => setSignupMode("domain-allowlist")}
              >
                <Text
                  style={[
                    styles.roleOptionText,
                    signupMode === "domain-allowlist" && styles.roleOptionTextSelected,
                  ]}
                >
                  Domain Allowlist
                </Text>
              </TouchableOpacity>
            </View>

            {signupMode === "domain-allowlist" && (
              <TextInput
                style={styles.modalInput}
                value={allowedDomains}
                onChangeText={setAllowedDomains}
                placeholder="example.com, company.org"
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setSignupModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalInviteButton, isSavingSignup && styles.modalButtonDisabled]}
                onPress={handleSaveSignupSettings}
                disabled={isSavingSignup}
              >
                <Text style={styles.modalInviteText}>{isSavingSignup ? "Saving..." : "Save"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Signup Settings Section - Admin Only */}
      {isAdmin && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Signup Settings</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.label}>Signup Mode</Text>
              <Text style={styles.value}>
                {workspace?.signupMode === "domain-allowlist" ? "Domain Allowlist" : "Invite Only"}
              </Text>
            </View>
            <View style={styles.divider} />
            <TouchableOpacity
              style={styles.inviteRow}
              onPress={() => {
                setSignupMode(workspace?.signupMode ?? "invite-only");
                setAllowedDomains((workspace?.allowedDomains ?? []).join(", "));
                setSignupModalVisible(true);
              }}
            >
              <Text style={styles.inviteButtonText}>Configure Signup Settings</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Onboarding</Text>
        <Text style={styles.sectionHint}>
          Revisit install instructions and verification for this workspace.
        </Text>
        <View style={styles.card}>
          <TouchableOpacity style={styles.row} onPress={handleOpenOnboardingGuide}>
            <Text style={styles.onboardingGuideText}>Open onboarding guide</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Legal</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => openLegalPage(PRIVACY_POLICY_URL)}
            accessibilityRole="link"
          >
            <Text style={styles.label}>Privacy Policy</Text>
          </TouchableOpacity>
          <View style={styles.divider} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => openLegalPage(TERMS_OF_SERVICE_URL)}
            accessibilityRole="link"
          >
            <Text style={styles.label}>Terms of Service</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.section}>
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Text style={styles.logoutButtonText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <TouchableOpacity
          style={styles.row}
          onPress={() => router.push("/(app)/delete-account" as never)}
          accessibilityRole="button"
        >
          <Text style={styles.logoutButtonText}>Delete Account</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>answel v{Constants.expoConfig?.version ?? "1.0.0"}</Text>
      </View>
    </ScrollView>
  );
}

const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  // Label: Geist Mono capitals (docs/design.md)
  sectionTitle: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    color: t.colors.textMuted,
    marginBottom: 8,
    marginLeft: 4,
    textTransform: "uppercase",
    letterSpacing: 0.96,
  },
  sectionHint: {
    fontSize: 13,
    color: t.colors.textMuted,
    marginBottom: 8,
    marginLeft: 4,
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
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  divider: {
    height: 1,
    backgroundColor: t.colors.border,
    marginLeft: 16,
  },
  label: {
    fontSize: 16,
  },
  value: {
    fontSize: 16,
    color: t.colors.textMuted,
  },
  workspaceIdContainer: {
    flex: 1,
  },
  workspaceIdHint: {
    fontSize: 12,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  workspaceIdValue: {
    fontSize: 14,
    color: t.colors.accent,
    fontFamily: t.fonts.mono,
    maxWidth: 100,
  },
  workspaceStatusText: {
    fontSize: 14,
    color: t.colors.accent,
    fontWeight: "500",
  },
  workspaceStatusTextActive: {
    color: t.colors.statusOpen,
  },
  logoutButton: {
    backgroundColor: t.colors.bg,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    padding: 16,
    alignItems: "center",
  },
  logoutButtonText: {
    color: t.colors.statusError,
    fontSize: 16,
    fontWeight: "600",
  },
  footer: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 16,
  },
  footerText: {
    color: t.colors.textMuted,
    fontFamily: t.fonts.mono,
    fontSize: 12,
  },
  originRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  originText: {
    fontSize: 14,
    flex: 1,
    fontFamily: t.fonts.mono,
  },
  removeButton: {
    padding: 4,
  },
  removeOriginText: {
    color: t.colors.statusError,
    fontSize: 14,
    fontWeight: "500",
  },
  emptyText: {
    fontSize: 14,
    color: t.colors.textMuted,
  },
  addOriginRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 8,
  },
  originInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    backgroundColor: t.colors.surface,
    borderRadius: t.radii.input,
    padding: 10,
    fontSize: 14,
  },
  addButton: {
    backgroundColor: t.colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: t.radii.button,
  },
  addButtonText: {
    color: t.colors.accentFg,
    fontSize: 14,
    fontWeight: "600",
  },
  memberRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    fontWeight: "500",
  },
  memberEmail: {
    fontSize: 13,
    color: t.colors.textMuted,
    marginTop: 2,
  },
  memberActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: t.radii.badge,
    backgroundColor: t.colors.surface2,
  },
  adminBadge: {
    backgroundColor: t.colors.surface2,
  },
  roleText: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.88,
    color: t.colors.textMuted,
  },
  adminText: {
    color: t.colors.accent,
  },
  removeButtonText: {
    color: t.colors.statusError,
    fontSize: 20,
    fontWeight: "600",
  },
  inviteRow: {
    padding: 16,
    alignItems: "center",
  },
  inviteButtonText: {
    color: t.colors.accent,
    fontSize: 14,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: t.colors.overlay,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    backgroundColor: t.colors.surface,
    borderRadius: t.radii.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    padding: 24,
    width: "100%",
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 16,
    textAlign: "center",
  },
  modalInput: {
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    backgroundColor: t.colors.bg,
    borderRadius: t.radii.input,
    padding: 12,
    fontSize: 16,
    marginBottom: 16,
  },
  roleSelector: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 20,
  },
  themeSelector: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
  },
  roleOption: {
    flex: 1,
    padding: 12,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.border,
    alignItems: "center",
  },
  roleOptionSelected: {
    borderColor: t.colors.text,
    backgroundColor: t.colors.surface2,
  },
  roleOptionText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
    color: t.colors.textMuted,
  },
  roleOptionTextSelected: {
    color: t.colors.text,
  },
  modalButtons: {
    flexDirection: "row",
    gap: 12,
  },
  modalCancelButton: {
    flex: 1,
    padding: 14,
    borderRadius: t.radii.button,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    alignItems: "center",
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: t.colors.textMuted,
  },
  modalInviteButton: {
    flex: 1,
    padding: 14,
    borderRadius: t.radii.button,
    backgroundColor: t.colors.accent,
    alignItems: "center",
  },
  modalButtonDisabled: {
    opacity: 0.5,
  },
  modalInviteText: {
    fontSize: 14,
    fontWeight: "600",
    color: t.colors.accentFg,
  },
  onboardingGuideText: {
    color: t.colors.accent,
    fontSize: 16,
    fontWeight: "500",
  },
}));
