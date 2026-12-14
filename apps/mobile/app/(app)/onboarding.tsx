import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { Text } from "../../src/components/Themed";
import { createUseStyles, useTheme } from "../../src/theme";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useAuth } from "../../src/contexts/AuthContext";
import { useBackend } from "../../src/contexts/BackendContext";
import { useOnboardingConvex } from "../../src/hooks/convex/useOnboardingConvex";

type VerificationStatus = "idle" | "checking" | "success" | "error";

const VERIFY_TIMEOUT_MS = 15000;

function formatTimestamp(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "unknown";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function formatClientType(clientType: string): string {
  if (clientType === "web_widget") {
    return "Web widget";
  }
  if (clientType === "mobile_sdk") {
    return "Mobile SDK";
  }
  return clientType.replace(/_/g, " ");
}

export default function OnboardingScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { activeWorkspaceId, user } = useAuth();
  const { activeBackend } = useBackend();
  const workspaceId = activeWorkspaceId ?? user?.workspaceId;

  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>("idle");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [localVerificationToken, setLocalVerificationToken] = useState<string | null>(null);

  const startRequestedRef = useRef(false);
  const tokenRequestedRef = useRef(false);
  const verifyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    onboardingState,
    integrationSignals,
    startHostedOnboarding,
    issueVerificationToken,
    completeWidgetStep,
  } = useOnboardingConvex(workspaceId);

  useEffect(() => {
    if (!onboardingState?.verificationToken) {
      return;
    }
    setLocalVerificationToken(onboardingState.verificationToken);
  }, [onboardingState?.verificationToken]);

  useEffect(() => {
    if (
      !workspaceId ||
      onboardingState === undefined ||
      onboardingState === null ||
      onboardingState.status !== "not_started" ||
      startRequestedRef.current
    ) {
      return;
    }

    startRequestedRef.current = true;
    void startHostedOnboarding({ workspaceId }).finally(() => {
      startRequestedRef.current = false;
    });
  }, [workspaceId, onboardingState, startHostedOnboarding]);

  useEffect(() => {
    if (
      !workspaceId ||
      onboardingState === undefined ||
      onboardingState === null ||
      onboardingState.verificationToken ||
      onboardingState.isWidgetVerified ||
      tokenRequestedRef.current
    ) {
      return;
    }

    tokenRequestedRef.current = true;
    void issueVerificationToken({ workspaceId })
      .then((result) => {
        setLocalVerificationToken(result.token);
      })
      .finally(() => {
        tokenRequestedRef.current = false;
      });
  }, [workspaceId, onboardingState, issueVerificationToken]);

  useEffect(() => {
    if (verificationStatus !== "checking" || !workspaceId || !onboardingState?.isWidgetVerified) {
      return;
    }

    let cancelled = false;
    void completeWidgetStep({
      workspaceId,
      token: onboardingState.verificationToken ?? undefined,
    }).then((result) => {
      if (cancelled) {
        return;
      }

      if (result.success) {
        setVerificationStatus("success");
        setVerificationMessage("Widget verified. You can now start in Inbox.");
      } else {
        setVerificationStatus("error");
        setVerificationMessage("Verification was detected but completion failed. Please retry.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    verificationStatus,
    onboardingState?.isWidgetVerified,
    onboardingState?.verificationToken,
    workspaceId,
    completeWidgetStep,
  ]);

  useEffect(() => {
    if (verificationStatus !== "checking") {
      return;
    }

    verifyTimeoutRef.current = setTimeout(() => {
      setVerificationStatus("error");
      setVerificationMessage(
        "No active widget/SDK installation detected yet. Confirm your setup is live, then retry."
      );
    }, VERIFY_TIMEOUT_MS);

    return () => {
      if (verifyTimeoutRef.current) {
        clearTimeout(verifyTimeoutRef.current);
        verifyTimeoutRef.current = null;
      }
    };
  }, [verificationStatus]);

  const handleVerify = async () => {
    if (!workspaceId) {
      return;
    }

    if (!onboardingState?.verificationToken && !localVerificationToken) {
      const issued = await issueVerificationToken({ workspaceId });
      setLocalVerificationToken(issued.token);
      setVerificationStatus("idle");
      setVerificationMessage(
        "A verification token was generated. Add it to your snippet, refresh your site, then verify again."
      );
      return;
    }

    if (onboardingState?.isWidgetVerified) {
      const completion = await completeWidgetStep({
        workspaceId,
        token: onboardingState.verificationToken ?? localVerificationToken ?? undefined,
      });

      if (completion.success) {
        setVerificationStatus("success");
        setVerificationMessage("Widget already verified. You can continue to Inbox.");
      } else {
        setVerificationStatus("error");
        setVerificationMessage("Verification exists, but completion failed. Please retry.");
      }
      return;
    }

    setVerificationStatus("checking");
    setVerificationMessage("Checking for active web or mobile widget sessions...");
  };

  const handleRegenerateToken = async () => {
    if (!workspaceId) {
      return;
    }

    const issued = await issueVerificationToken({ workspaceId });
    setLocalVerificationToken(issued.token);
    setVerificationStatus("idle");
    setVerificationMessage("Generated a new token. Update your snippet and verify again.");
  };

  const handleCopy = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    Alert.alert("Copied", `${label} copied to clipboard.`);
  };

  const verificationToken = onboardingState?.verificationToken ?? localVerificationToken;
  const isVerified = onboardingState?.isWidgetVerified ?? false;
  const detectedIntegrations = integrationSignals?.integrations ?? [];
  const showInstallGuidance = !isVerified;
  const resolvedConvexUrl = activeBackend?.convexUrl ?? "YOUR_CONVEX_URL";
  const resolvedWorkspaceId = workspaceId ?? "YOUR_WORKSPACE_ID";
  const webSnippetLines = [
    "<script",
    '  src="https://cdn.answel.com/widget.js"',
    `  data-answel-convex-url="${resolvedConvexUrl}"`,
    `  data-answel-workspace-id="${resolvedWorkspaceId}"`,
    '  data-answel-track-page-views="true"',
    verificationToken ? `  data-answel-onboarding-verification-token="${verificationToken}"` : null,
    "></script>",
  ];
  const webSnippetWithToken = webSnippetLines.filter(Boolean).join("\n");

  const reactNativeSnippet = `import { AnswelSDK } from "@answel/react-native-sdk";

await AnswelSDK.initialize({
  workspaceId: "${resolvedWorkspaceId}",
  convexUrl: "${resolvedConvexUrl}",
});`;

  if (onboardingState === undefined) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
        <Text style={styles.loadingText}>Loading onboarding...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Widget onboarding</Text>
      <Text style={styles.subtitle}>
        Until your widget is verified, this page is your default start. You can still go to Inbox
        anytime.
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Status</Text>
        <View style={[styles.badge, isVerified ? styles.badgeSuccess : styles.badgePending]}>
          <Text
            style={[
              styles.badgeText,
              isVerified ? styles.badgeTextSuccess : styles.badgeTextPending,
            ]}
          >
            {isVerified ? "Verified" : "Pending verification"}
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.cardTitle}>Detected installations</Text>
          <View style={styles.signalCountBadge}>
            <Text style={styles.signalCountText}>{detectedIntegrations.length}</Text>
          </View>
        </View>
        <Text style={styles.cardDescription}>
          Signals are based on widget sessions from the last 30 days.
        </Text>

        {detectedIntegrations.length > 0 ? (
          <View style={styles.integrationList}>
            {detectedIntegrations.map((signal) => {
              const recognized = signal.isActiveNow && signal.matchesCurrentVerificationWindow;
              const statusLabel = recognized
                ? "Recognized"
                : signal.isActiveNow
                  ? "Active"
                  : "Inactive";

              return (
                <View key={signal.id} style={styles.integrationItem}>
                  <View style={styles.integrationHeader}>
                    <Text style={styles.integrationTitle}>
                      {formatClientType(signal.clientType)}
                      {signal.clientVersion ? ` v${signal.clientVersion}` : ""}
                    </Text>
                    <View
                      style={[
                        styles.integrationStatus,
                        recognized
                          ? styles.integrationStatusRecognized
                          : signal.isActiveNow
                            ? styles.integrationStatusActive
                            : styles.integrationStatusInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.integrationStatusText,
                          recognized
                            ? styles.integrationStatusTextRecognized
                            : signal.isActiveNow
                              ? styles.integrationStatusTextActive
                              : styles.integrationStatusTextInactive,
                        ]}
                      >
                        {statusLabel}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.integrationMeta} numberOfLines={2}>
                    {signal.origin ??
                      signal.currentUrl ??
                      signal.clientIdentifier ??
                      "Unknown source"}
                    {" · Last seen "}
                    {formatTimestamp(signal.lastSeenAt)}
                    {" · Active sessions "}
                    {signal.activeSessionCount}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={styles.emptyStateText}>
            No active widget/SDK installations detected yet for this workspace.
          </Text>
        )}
      </View>

      {showInstallGuidance ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Install widget / SDK</Text>
          <Text style={styles.cardDescription}>
            Add one of these setups, then retry verification. This matches the hosted web onboarding
            guidance.
          </Text>

          <Text style={styles.label}>Web widget snippet</Text>
          <View style={styles.snippetBox}>
            <Text style={styles.snippetText}>{webSnippetWithToken}</Text>
          </View>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => {
              void handleCopy(webSnippetWithToken, "Web widget snippet");
            }}
          >
            <Text style={styles.secondaryButtonText}>Copy web snippet</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <Text style={styles.label}>React Native SDK init</Text>
          <View style={styles.snippetBox}>
            <Text style={styles.snippetText}>{reactNativeSnippet}</Text>
          </View>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => {
              void handleCopy(reactNativeSnippet, "React Native SDK snippet");
            }}
          >
            <Text style={styles.secondaryButtonText}>Copy SDK snippet</Text>
          </TouchableOpacity>

          <Text style={styles.helperText}>
            If this workspace is not the one you installed on, switch workspace in Settings and
            retry.
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Setup values</Text>

        <View style={styles.row}>
          <View style={styles.rowTextWrap}>
            <Text style={styles.label}>Workspace ID</Text>
            <Text style={styles.value} numberOfLines={1}>
              {workspaceId ?? "Unavailable"}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => workspaceId && handleCopy(workspaceId, "Workspace ID")}
            disabled={!workspaceId}
          >
            <Text style={styles.secondaryButtonText}>Copy</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.divider} />

        <View style={styles.row}>
          <View style={styles.rowTextWrap}>
            <Text style={styles.label}>Verification token</Text>
            <Text style={styles.value} numberOfLines={1}>
              {verificationToken ?? "Generating..."}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => verificationToken && handleCopy(verificationToken, "Verification token")}
            disabled={!verificationToken}
          >
            <Text style={styles.secondaryButtonText}>Copy</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.divider} />

        <View style={styles.rowTextWrap}>
          <Text style={styles.label}>Backend</Text>
          <Text style={styles.value} numberOfLines={1}>
            {activeBackend?.convexUrl ?? "Not connected"}
          </Text>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.primaryButton, verificationStatus === "checking" && styles.buttonDisabled]}
        onPress={() => void handleVerify()}
        disabled={verificationStatus === "checking"}
      >
        <Text style={styles.primaryButtonText}>
          {verificationStatus === "checking" ? "Verifying..." : "Verify installation"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.ghostButton} onPress={() => void handleRegenerateToken()}>
        <Text style={styles.ghostButtonText}>Generate new token</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.ghostButton}
        onPress={() => router.push("/(app)/inbox" as never)}
      >
        <Text style={styles.ghostButtonText}>Go to Inbox</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.ghostButton} onPress={() => router.push("/(app)/settings")}>
        <Text style={styles.ghostButtonText}>Open Settings</Text>
      </TouchableOpacity>

      {verificationMessage ? (
        <Text
          style={[
            styles.message,
            verificationStatus === "error"
              ? styles.messageError
              : verificationStatus === "success"
                ? styles.messageSuccess
                : styles.messageNeutral,
          ]}
        >
          {verificationMessage}
        </Text>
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
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: t.colors.bg,
  },
  loadingText: {
    marginTop: 12,
    color: t.colors.textMuted,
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
    padding: 14,
    gap: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  cardDescription: {
    fontSize: 12,
    lineHeight: 18,
    color: t.colors.textMuted,
    marginTop: -4,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  signalCountBadge: {
    minWidth: 24,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: t.colors.surface2,
    alignItems: "center",
  },
  signalCountText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    color: t.colors.textMuted,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  rowTextWrap: {
    flex: 1,
    gap: 4,
  },
  // Label: Geist Mono capitals
  label: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.88,
    color: t.colors.textMuted,
  },
  value: {
    fontSize: 13,
    fontFamily: t.fonts.mono,
  },
  integrationList: {
    gap: 8,
  },
  integrationItem: {
    borderWidth: 1,
    borderColor: t.colors.border,
    borderRadius: t.radii.input,
    padding: 10,
    gap: 6,
    backgroundColor: t.colors.bg,
  },
  integrationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  integrationTitle: {
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  integrationStatus: {
    borderRadius: t.radii.badge,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  integrationStatusRecognized: {},
  integrationStatusActive: {},
  integrationStatusInactive: {},
  integrationStatusText: {
    fontFamily: t.fonts.mono,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.88,
  },
  integrationStatusTextRecognized: {
    color: t.colors.statusOpen,
  },
  integrationStatusTextActive: {
    color: t.colors.accent,
  },
  integrationStatusTextInactive: {
    color: t.colors.textMuted,
  },
  integrationMeta: {
    fontSize: 12,
    color: t.colors.textMuted,
    lineHeight: 17,
  },
  emptyStateText: {
    fontSize: 13,
    color: t.colors.textMuted,
    lineHeight: 18,
  },
  snippetBox: {
    borderWidth: 1,
    borderColor: t.colors.border,
    borderRadius: t.radii.input,
    backgroundColor: t.colors.surface,
    padding: 10,
  },
  snippetText: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: t.fonts.mono,
  },
  divider: {
    height: 1,
    backgroundColor: t.colors.border,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: t.radii.badge,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: t.colors.border,
  },
  badgePending: {},
  badgeSuccess: {},
  badgeText: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
  },
  badgeTextPending: {
    color: t.colors.statusSnoozed,
  },
  badgeTextSuccess: {
    color: t.colors.statusOpen,
  },
  // Main action of the screen: accent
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
  ghostButton: {
    borderRadius: t.radii.button,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: t.colors.bg,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
  },
  ghostButtonText: {
    fontSize: 14,
    fontWeight: "500",
  },
  secondaryButton: {
    borderRadius: t.radii.button,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
  },
  secondaryButtonText: {
    fontSize: 13,
    fontWeight: "500",
  },
  helperText: {
    fontSize: 12,
    color: t.colors.textMuted,
    lineHeight: 18,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  message: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 4,
  },
  messageNeutral: {
    color: t.colors.textMuted,
  },
  messageError: {
    color: t.colors.statusError,
  },
  messageSuccess: {
    color: t.colors.statusOpen,
  },
}));
