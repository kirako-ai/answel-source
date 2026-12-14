"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { normalizeUnknownError, type ErrorFeedbackMessage } from "@answel/web-shared";
import { useAuth } from "@/contexts/AuthContext";
import { automationSettingsBadge } from "../automationSettingsDisplay";
import {
  SETTINGS_SECTION_CONFIG,
  resolveSettingsLocation,
  type CoreSettingsSectionId,
  type SettingsMovedNotice,
  type SettingsSectionId,
} from "../settingsSections";
import { useTeamMembersSettings } from "../useTeamMembersSettings";
import { useSettingsPageConvex } from "./useSettingsPageConvex";

export function useSettingsPageController() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, activeWorkspace } = useAuth();
  const [locationHash, setLocationHash] = useState("");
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
    return SETTINGS_SECTION_CONFIG.map((section) => section.id).filter((sectionId) => {
      if (sectionId === "email" || sectionId === "data-privacy") {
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

  const [expandedSectionId, setExpandedSectionId] = useState<CoreSettingsSectionId | null>(
    defaultExpandedSectionId ?? "workspace"
  );
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const [movedNotice, setMovedNotice] = useState<SettingsMovedNotice | null>(null);

  useEffect(() => {
    const readHash = () => setLocationHash(window.location.hash.replace(/^#/, ""));
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  useEffect(() => {
    if (expandedSectionId && !visibleSectionIds.includes(expandedSectionId)) {
      setExpandedSectionId(defaultExpandedSectionId);
    }
  }, [defaultExpandedSectionId, expandedSectionId, visibleSectionIds]);

  const openSection = (sectionId: CoreSettingsSectionId, scrollId = sectionId) => {
    setMovedNotice(null);
    setExpandedSectionId(sectionId);
    setScrollTarget(scrollId);
    const params = new URLSearchParams(searchParams.toString());
    const sectionChanged = params.get("section") !== sectionId;
    params.set("section", sectionId);
    const nextUrl = `/settings?${params.toString()}#${scrollId}`;
    window.history.replaceState(null, "", nextUrl);
    setLocationHash(scrollId);
    if (sectionChanged) {
      router.replace(nextUrl, { scroll: false });
      window.requestAnimationFrame(() => {
        if (window.location.hash !== `#${scrollId}`) {
          window.history.replaceState(null, "", nextUrl);
        }
      });
    }
  };

  const requestedSection = searchParams.get("section") || locationHash;

  useEffect(() => {
    if (!requestedSection) return;
    const location = resolveSettingsLocation(requestedSection);
    if (!location) return;
    if (location.kind === "moved") {
      setMovedNotice(location.notice);
      return;
    }
    if (!visibleSectionIds.includes(location.sectionId)) return;
    setMovedNotice(null);
    setExpandedSectionId(location.sectionId);
    setScrollTarget(location.scrollId);
  }, [requestedSection, visibleSectionIds]);

  useEffect(() => {
    if (!scrollTarget) return;
    const sectionElement =
      document.getElementById(scrollTarget) ??
      (expandedSectionId ? document.getElementById(expandedSectionId) : null);
    if (!sectionElement) return;
    sectionElement.scrollIntoView({ behavior: "auto", block: "start" });
    sectionElement.focus({ preventScroll: true });
  }, [expandedSectionId, scrollTarget]);

  useEffect(() => {
    if (!movedNotice) return;
    document.getElementById(movedNotice.id)?.scrollIntoView({ behavior: "auto", block: "start" });
  }, [movedNotice]);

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
      email: emailEnabled
        ? { label: "Enabled", tone: "success" as const }
        : { label: "Disabled", tone: "warning" as const },
      "email-channel": emailEnabled
        ? { label: "Enabled", tone: "success" as const }
        : { label: "Disabled", tone: "warning" as const },
      messenger: { label: "Managed", tone: "neutral" as const },
      "audit-logs": { label: "History", tone: "neutral" as const },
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

  const isSectionExpanded = (sectionId: CoreSettingsSectionId) => expandedSectionId === sectionId;

  const toggleSection = (sectionId: CoreSettingsSectionId) => {
    setMovedNotice(null);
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
    movedNotice,
    visibleSections,
    user,
    workspace,
  };
}
