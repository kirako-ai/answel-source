import { useEffect, useMemo, useState } from "react";
import { View, TouchableOpacity, ScrollView, Alert } from "react-native";
import { Text } from "../../src/components/Themed";
import { createUseStyles } from "../../src/theme";
import type { Id } from "@answel/convex/dataModel";
import { useAuth } from "../../src/contexts/AuthContext";
import { getErrorMessage } from "../../src/utils/errorMessage";

export default function WorkspaceSelectionScreen() {
  const styles = useStyles();
  const {
    workspaces,
    activeWorkspace,
    activeWorkspaceId,
    switchWorkspace,
    completeWorkspaceSelection,
  } = useAuth();
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<Id<"workspaces"> | null>(
    activeWorkspaceId
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setSelectedWorkspaceId(activeWorkspaceId);
  }, [activeWorkspaceId]);

  const workspaceOptions = useMemo(
    () => [...workspaces].sort((left, right) => left.name.localeCompare(right.name)),
    [workspaces]
  );

  const handleContinue = async () => {
    if (!selectedWorkspaceId) {
      Alert.alert("Select a workspace", "Choose the workspace you want to use in this session.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (selectedWorkspaceId !== activeWorkspaceId) {
        await switchWorkspace(selectedWorkspaceId);
      }
      await completeWorkspaceSelection();
    } catch (error) {
      Alert.alert("Unable to continue", getErrorMessage(error, "Try again."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Choose your workspace</Text>
      <Text style={styles.subtitle}>
        You belong to multiple workspaces. Pick one to continue. You can switch anytime from
        Settings.
      </Text>

      <View style={styles.card}>
        {workspaceOptions.map((workspace, index) => {
          const isSelected = workspace._id === selectedWorkspaceId;
          return (
            <View key={workspace._id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <TouchableOpacity
                style={styles.optionRow}
                disabled={isSubmitting}
                onPress={() => setSelectedWorkspaceId(workspace._id)}
              >
                <View style={styles.optionTextWrap}>
                  <Text style={styles.optionName}>{workspace.name}</Text>
                  <Text style={styles.optionRole}>{workspace.role}</Text>
                </View>
                <View style={[styles.optionIndicator, isSelected && styles.optionIndicatorActive]}>
                  {isSelected ? <View style={styles.optionIndicatorDot} /> : null}
                </View>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      <TouchableOpacity
        style={[styles.primaryButton, isSubmitting && styles.buttonDisabled]}
        onPress={() => {
          void handleContinue();
        }}
        disabled={isSubmitting}
      >
        <Text style={styles.primaryButtonText}>{isSubmitting ? "Saving..." : "Continue"}</Text>
      </TouchableOpacity>

      {activeWorkspace ? (
        <Text style={styles.helperText}>Current default: {activeWorkspace.name}</Text>
      ) : null}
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
  optionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionTextWrap: {
    flex: 1,
    gap: 4,
  },
  optionName: {
    fontSize: 16,
    fontWeight: "600",
  },
  optionRole: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    color: t.colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.88,
  },
  optionIndicator: {
    width: 20,
    height: 20,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: t.colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  optionIndicatorActive: {
    borderColor: t.colors.accent,
  },
  optionIndicatorDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: t.colors.accent,
  },
  divider: {
    height: 1,
    backgroundColor: t.colors.border,
    marginLeft: 14,
  },
  primaryButton: {
    backgroundColor: t.colors.accent,
    borderRadius: t.radii.button,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: t.colors.accentFg,
    fontSize: 15,
    fontWeight: "600",
  },
  helperText: {
    fontSize: 12,
    color: t.colors.textMuted,
    textAlign: "center",
  },
  buttonDisabled: {
    opacity: 0.7,
  },
}));
