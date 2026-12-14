"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { normalizeUnknownError, type ErrorFeedbackMessage } from "@answel/web-shared";
import { useAuth } from "@/contexts/AuthContext";
import { automationSettingsBadge } from "../automationSettingsDisplay";
import { SETTINGS_SECTION_CONFIG, type SettingsSectionId } from "../settingsSections";
import { useTeamMembersSettings } from "../useTeamMembersSettings";
import { useSettingsPageConvex } from "./useSettingsPageConvex";

export function useSettingsPageController() {
  const searchParams = useSearchParams();
  const { user, activeWorkspace } = useAuth();
  const [copied, setCopied] = useState(false);
  const [newOrigin, setNewOrigin] = useState("");
  const [signupMode, setSignupMode] = useState<"invite-only" | "domain-allowlist">("invite-only");
  const [allowedDomains, setAllowedDomains] = useState("");
  const [isSavingSignup, setIsSavingSignup] = useState(false);
  const [helpCenterAccessPolicy, setHelpCenterAccessPolicy] = useState<"public" | "restricted">(
    "public"
  );
  const [isSavingHelpCenterPolicy, setIsSavingHelpCenterPolicy] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [emailFromName, setEmailFromName] = useState("");
  const [emailFromEmail, setEmailFromEmail] = useState("");
  const [emailSignature, setEmailSignature] = useState("");
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [pageErrorFeedback, setPageErrorFeedback] = useState<ErrorFeedbackMessage | null>(null);

  const {
    aiSettings,
    automationSettings,
    emailConfig,
    members,
    mobileDeviceStats,
    pendingInvitations,
    replySenderOptions,
    securityAccess,
    updateAllowedOrigins,
    updateHelpCenterAccessPolicy,
    updateSignupSettings,
    upsertEmailConfig,
    workspace,
  } = useSettingsPageConvex(activeWorkspace?._id);

  const isOwner = activeWorkspace?.role === "owner";
  const isAdmin = activeWorkspace?.role === "admin" || isOwner;

  const setSettingsErrorFeedback = (
    error: unknown,
    fallbackMessage: string,
    nextAction: string
  ) => {
    setPageErrorFeedback(
      normalizeUnknownError(error, {
        fallbackMessage,
        nextAction,
      })
    );
  };

  const teamSettings = useTeamMembersSettings({
    workspaceId: activeWorkspace?._id,
    onError: setSettingsErrorFeedback,
  });

  useEffect(() => {
    if (!workspace) {
      return;
    }

    setSignupMode(workspace.signupMode ?? "invite-only");
    setAllowedDomains((workspace.allowedDomains ?? []).join(", "));
    setHelpCenterAccessPolicy(workspace.helpCenterAccessPolicy ?? "public");
  }, [workspace]);

  useEffect(() => {
    if (!emailConfig) {
      return;
    }

    setEmailEnabled(emailConfig.enabled);
    setEmailFromName(emailConfig.fromName ?? "");
    setEmailFromEmail(emailConfig.fromEmail ?? "");
    setEmailSignature(emailConfig.signature ?? "");
  }, [emailConfig]);

  const handleSaveSignupSettings = async () => {
    if (!activeWorkspace?._id) {
      return;
    }
    setPageErrorFeedback(null);

    setIsSavingSignup(true);
    try {
      const domains = allowedDomains
        .split(",")
        .map((domain) => domain.trim().toLowerCase())
        .filter((domain) => domain.length > 0);

      await updateSignupSettings({
        workspaceId: activeWorkspace._id,
        signupMode,
        allowedDomains: signupMode === "domain-allowlist" ? domains : [],
      });
    } catch (error) {
      setSettingsErrorFeedback(
        error,
        "Failed to save signup settings",
        "Review signup settings and try again."
      );
    } finally {
      setIsSavingSignup(false);
    }
  };

  const handleSaveHelpCenterAccessPolicy = async () => {
    if (!activeWorkspace?._id) {
      return;
    }
    setPageErrorFeedback(null);

    setIsSavingHelpCenterPolicy(true);
    try {
      await updateHelpCenterAccessPolicy({
        workspaceId: activeWorkspace._id,
        policy: helpCenterAccessPolicy,
      });
    } catch (error) {
      setSettingsErrorFeedback(
        error,
        "Failed to save help center access policy",
        "Confirm access policy values and try again."
      );
    } finally {
      setIsSavingHelpCenterPolicy(false);
    }
  };

  const copyWorkspaceId = () => {
    if (!activeWorkspace?._id) {
      return;
    }

    navigator.clipboard.writeText(activeWorkspace._id);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleAddOrigin = async () => {
    if (!newOrigin.trim() || !activeWorkspace?._id) {
      return;
    }

    const currentOrigins = workspace?.allowedOrigins || [];
    await updateAllowedOrigins({
      workspaceId: activeWorkspace._id,
      allowedOrigins: [...currentOrigins, newOrigin.trim()],
    });
    setNewOrigin("");
  };

  const handleRemoveOrigin = async (origin: string) => {
    if (!activeWorkspace?._id) {
      return;
    }

    const currentOrigins = workspace?.allowedOrigins || [];
    await updateAllowedOrigins({
      workspaceId: activeWorkspace._id,
      allowedOrigins: currentOrigins.filter((currentOrigin) => currentOrigin !== origin),
    });
  };

  const handleSaveEmailSettings = async () => {
    if (!activeWorkspace?._id) {
      return;
    }
    setPageErrorFeedback(null);

    setIsSavingEmail(true);
    try {
      await upsertEmailConfig({
        workspaceId: activeWorkspace._id,
        fromName: emailFromName || undefined,
        fromEmail: emailFromEmail || undefined,
        signature: emailSignature || undefined,
        enabled: emailEnabled,
      });
    } catch (error) {
      setSettingsErrorFeedback(
        error,
        "Failed to save email settings",
        "Review email fields and try again."
      );
    } finally {
      setIsSavingEmail(false);
    }
  };

  const visibleSectionIds = useMemo(() => {
    const allSectionIds = SETTINGS_SECTION_CONFIG.map((section) => section.id);
    return allSectionIds.filter((sectionId) => {
      if (sectionId === "signup-auth" || sectionId === "help-center-access") {
        return isAdmin;
      }
      if (
        sectionId === "email-channel" ||
        sectionId === "email-domains" ||
        sectionId === "api-keys" ||
        sectionId === "webhooks" ||
        sectionId === "push-credentials" ||
        sectionId === "data-privacy"
      ) {
        return isAdmin;
      }
      return true;
    });
  }, [isAdmin]);

  const visibleSections = useMemo(
    () => SETTINGS_SECTION_CONFIG.filter((section) => visibleSectionIds.includes(section.id)),
    [visibleSectionIds]
  );

  const defaultExpandedSectionId = useMemo(
    () =>
      visibleSections.find((section) => section.defaultExpanded)?.id ??
      visibleSections[0]?.id ??
      null,
    [visibleSections]
  );

  const [expandedSectionId, setExpandedSectionId] = useState<SettingsSectionId | null>(
    defaultExpandedSectionId
  );

  useEffect(() => {
    if (expandedSectionId && !visibleSectionIds.includes(expandedSectionId)) {
      setExpandedSectionId(defaultExpandedSectionId);
    }
  }, [defaultExpandedSectionId, expandedSectionId, visibleSectionIds]);

  // Expands a section and brings it into view (deep links and the settings navigation).
  const openSection = (sectionId: SettingsSectionId) => {
    setExpandedSectionId(sectionId);

    window.requestAnimationFrame(() => {
      const sectionElement = document.getElementById(sectionId);
      if (!sectionElement) {
        return;
      }

      sectionElement.scrollIntoView({ behavior: "auto", block: "start" });
      sectionElement.focus({ preventScroll: true });
    });
  };

  useEffect(() => {
    const deepLinkedSection = searchParams.get("section");
    if (!deepLinkedSection) {
      return;
    }

    const sectionId = deepLinkedSection as SettingsSectionId;
    if (!visibleSectionIds.includes(sectionId)) {
      return;
    }

    openSection(sectionId);
  }, [searchParams, visibleSectionIds]);

  const statusBySection = useMemo(() => {
    const originCount = workspace?.allowedOrigins?.length ?? 0;
    const automationBadge = automationSettingsBadge(automationSettings);
    const securityDenied =
      securityAccess?.status === "ok" ? !securityAccess.canManageSecurity : false;

    return {
      workspace: { label: "Active", tone: "success" as const },
      "team-members": {
        label: `${members?.length ?? 0} member${members?.length === 1 ? "" : "s"}`,
        tone: "neutral" as const,
      },
      "signup-auth": {
        label: signupMode === "invite-only" ? "Invite only" : "Domain allowlist",
        tone: "neutral" as const,
      },
      "allowed-origins":
        originCount > 0
          ? { label: `${originCount} configured`, tone: "success" as const }
          : { label: "Needs attention", tone: "warning" as const },
      "help-center-access": {
        label: helpCenterAccessPolicy === "public" ? "Public" : "Restricted",
        tone: "neutral" as const,
      },
      security:
        securityDenied || securityAccess?.status === "unauthenticated"
          ? { label: "Permission required", tone: "warning" as const }
          : { label: "Managed", tone: "success" as const },
      "messenger-customization": { label: "Managed", tone: "neutral" as const },
      "messenger-home": { label: "Managed", tone: "neutral" as const },
      automation: automationBadge,
      "ai-agent":
        aiSettings?.enabled === true
          ? { label: "Enabled", tone: "success" as const }
          : { label: "Disabled", tone: "warning" as const },
      notifications: { label: "Managed", tone: "neutral" as const },
      "email-channel": emailEnabled
        ? { label: "Enabled", tone: "success" as const }
        : { label: "Disabled", tone: "warning" as const },
      "email-domains": { label: "Campaigns", tone: "neutral" as const },
      "mobile-devices": {
        label: mobileDeviceStats ? `${mobileDeviceStats.total} devices` : "No devices",
        tone:
          mobileDeviceStats && mobileDeviceStats.total > 0
            ? ("success" as const)
            : ("neutral" as const),
      },
      installations: { label: "In onboarding", tone: "neutral" as const },
    } satisfies Partial<
      Record<
        SettingsSectionId,
        { label: string; tone: "neutral" | "success" | "warning" | "danger" }
      >
    >;
  }, [
    aiSettings?.enabled,
    automationSettings,
    emailEnabled,
    helpCenterAccessPolicy,
    members?.length,
    mobileDeviceStats,
    securityAccess?.canManageSecurity,
    securityAccess?.status,
    signupMode,
    workspace?.allowedOrigins?.length,
  ]);

  const isSectionExpanded = (sectionId: SettingsSectionId) => expandedSectionId === sectionId;

  const toggleSection = (sectionId: SettingsSectionId) => {
    setExpandedSectionId((currentSectionId) => (currentSectionId === sectionId ? null : sectionId));
  };

  return {
    activeWorkspace,
    aiSettings,
    allowedDomains,
    automationSettings,
    copied,
    copyWorkspaceId,
    emailConfig,
    emailEnabled,
    emailFromEmail,
    emailFromName,
    emailSignature,
    handleAddOrigin,
    handleRemoveOrigin,
    handleSaveEmailSettings,
    handleSaveHelpCenterAccessPolicy,
    handleSaveSignupSettings,
    helpCenterAccessPolicy,
    isAdmin,
    isOwner,
    isSavingEmail,
    isSavingHelpCenterPolicy,
    isSavingSignup,
    isSectionExpanded,
    members,
    mobileDeviceStats,
    newOrigin,
    pageErrorFeedback,
    pendingInvitations,
    replySenderOptions,
    securityAccess,
    setAllowedDomains,
    setEmailEnabled,
    setEmailFromEmail,
    setEmailFromName,
    setEmailSignature,
    setHelpCenterAccessPolicy,
    setNewOrigin,
    setSignupMode,
    signupMode,
    statusBySection,
    teamSettings,
    toggleSection,
    openSection,
    expandedSectionId,
    visibleSections,
    user,
    workspace,
  };
}
