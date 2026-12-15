"use client";

import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, Globe } from "lucide-react";
import { Alert, AlertDescription, AlertTitle, Button, Card, Input, PageHeader } from "@answel/ui";
import { AppLayout } from "@/components/AppLayout";
import { ErrorFeedbackBanner } from "@/components/ErrorFeedbackBanner";
import { AuditLogViewer } from "./AuditLogViewer";
import { AutomationSettingsSection } from "./AutomationSettingsSection";
import { BillingSettingsSection } from "./BillingSettingsSection";
import { EmailChannelSection } from "./EmailChannelSection";
import { EmailDomainsSection } from "./EmailDomainsSection";
import { HomeSettingsSection } from "./HomeSettingsSection";
import { MessengerSettingsSection } from "./MessengerSettingsSection";
import { NotificationSettingsSection } from "./NotificationSettingsSection";
import { SecuritySettingsSection } from "./SecuritySettingsSection";
import { SettingsSectionContainer } from "./SettingsSectionContainer";
import { SettingsSectionNav } from "./SettingsSectionNav";
import { SignupAuthSection } from "./SignupAuthSection";
import { TeamMembersSection } from "./TeamMembersSection";
import { WorkspaceDataSection } from "./WorkspaceDataSection";
import { WorkspaceGeneralSection } from "./WorkspaceGeneralSection";
import { useSettingsPageController } from "./hooks/useSettingsPageController";

function SettingsContent(): React.JSX.Element | null {
  const {
    activeWorkspace,
    allowedDomains,
    copied,
    copyWorkspaceId,
    emailConfig,
    emailEnabled,
    emailFromEmail,
    emailFromName,
    emailSignature,
    expandedSectionId,
    handleAddOrigin,
    handleRemoveOrigin,
    handleSaveEmailSettings,
    handleSaveSignupSettings,
    isAdmin,
    isOwner,
    isSavingEmail,
    isSavingSignup,
    members,
    movedNotice,
    newOrigin,
    openSection,
    pageErrorFeedback,
    pendingInvitations,
    replySenderOptions,
    setAllowedDomains,
    setEmailEnabled,
    setEmailFromEmail,
    setEmailFromName,
    setEmailSignature,
    setNewOrigin,
    setSignupMode,
    signupMode,
    statusBySection,
    teamSettings,
    user,
    visibleSections,
    workspace,
  } = useSettingsPageController();

  if (!user || !activeWorkspace) {
    return null;
  }

  const activeSectionId =
    expandedSectionId === "email" || expandedSectionId === "data-privacy"
      ? isAdmin
        ? expandedSectionId
        : "workspace"
      : (expandedSectionId ?? "workspace");

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-8 px-4 py-6 sm:px-6 lg:flex-row lg:gap-10 lg:px-10 lg:py-8">
      <SettingsSectionNav
        sections={visibleSections}
        expandedSectionId={expandedSectionId}
        onOpenSection={openSection}
      />
      <div className="min-w-0 max-w-[920px] flex-1 space-y-6">
        <PageHeader
          eyebrow="SETTINGS"
          title="Settings"
          description="Manage workspace configuration, channels, team access, and security."
        />

        {pageErrorFeedback && <ErrorFeedbackBanner feedback={pageErrorFeedback} />}

        {movedNotice && (
          <Alert id={movedNotice.id} variant="ai">
            <AlertTitle>{movedNotice.title}</AlertTitle>
            <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <span>{movedNotice.description}</span>
              <Button variant="outline" size="sm" asChild>
                <Link href={movedNotice.href}>
                  {movedNotice.actionLabel}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-4">
          {activeSectionId === "workspace" && (
            <SettingsSectionContainer
              id="workspace"
              title="Workspace"
              description="Name, ID, and workspace identity details."
              statusLabel={statusBySection.workspace?.label}
              statusTone={statusBySection.workspace?.tone}
            >
              <WorkspaceGeneralSection
                workspaceId={activeWorkspace._id}
                workspaceName={activeWorkspace.name}
                isAdmin={isAdmin}
                copied={copied}
                onCopyWorkspaceId={copyWorkspaceId}
              />
            </SettingsSectionContainer>
          )}

          {activeSectionId === "team-members" && (
            <SettingsSectionContainer
              id="team-members"
              title="Team"
              description="Invite teammates, manage roles, and transfer ownership."
              statusLabel={statusBySection["team-members"]?.label}
              statusTone={statusBySection["team-members"]?.tone}
            >
              <TeamMembersSection
                workspaceId={activeWorkspace._id}
                isAdmin={isAdmin}
                isOwner={isOwner}
                currentUserId={user?._id}
                members={members}
                pendingInvitations={pendingInvitations}
                controller={teamSettings}
              />
            </SettingsSectionContainer>
          )}

          {activeSectionId === "billing" && (
            <SettingsSectionContainer
              id="billing"
              title="Billing"
              description="Trial, subscription, payment method, and invoices."
            >
              <BillingSettingsSection workspaceId={activeWorkspace._id} />
            </SettingsSectionContainer>
          )}

          {isAdmin && activeSectionId === "data-privacy" && (
            <SettingsSectionContainer
              id="data-privacy"
              title="Data & Privacy"
              description="Export all workspace data or delete the workspace."
            >
              <WorkspaceDataSection
                workspaceId={activeWorkspace._id}
                workspaceName={activeWorkspace.name}
                isOwner={isOwner}
              />
            </SettingsSectionContainer>
          )}

          {activeSectionId === "messenger" && (
            <SettingsSectionContainer
              id="messenger"
              title="Messenger & Home"
              description="Branding, theme, launcher, home cards, CSAT rating, and self-serve rules."
              statusLabel={statusBySection.messenger?.label}
              statusTone={statusBySection.messenger?.tone}
            >
              <div className="space-y-6">
                <div id="messenger-customization" tabIndex={-1}>
                  <MessengerSettingsSection workspaceId={activeWorkspace._id} />
                </div>
                <div id="messenger-home" tabIndex={-1}>
                  <HomeSettingsSection workspaceId={activeWorkspace._id} />
                </div>
                <div id="messenger-automation" tabIndex={-1}>
                  <AutomationSettingsSection workspaceId={activeWorkspace._id} />
                </div>
              </div>
            </SettingsSectionContainer>
          )}

          {isAdmin && activeSectionId === "email" && (
            <SettingsSectionContainer
              id="email"
              title="Email & Domains"
              description="Inbox email channel, sending domains, and campaign senders."
              statusLabel={statusBySection.email?.label}
              statusTone={statusBySection.email?.tone}
            >
              <div className="space-y-6">
                <div id="email-channel" tabIndex={-1}>
                  <EmailChannelSection
                    emailEnabled={emailEnabled}
                    setEmailEnabled={setEmailEnabled}
                    forwardingAddress={emailConfig?.forwardingAddress}
                    emailFromName={emailFromName}
                    setEmailFromName={setEmailFromName}
                    emailFromEmail={emailFromEmail}
                    setEmailFromEmail={setEmailFromEmail}
                    defaultFromAddress={replySenderOptions?.defaultAddress}
                    verifiedDomains={replySenderOptions?.verifiedDomains ?? []}
                    emailSignature={emailSignature}
                    setEmailSignature={setEmailSignature}
                    isSavingEmail={isSavingEmail}
                    onSave={handleSaveEmailSettings}
                  />
                </div>
                <div id="email-domains" tabIndex={-1}>
                  <EmailDomainsSection workspaceId={activeWorkspace._id} />
                </div>
              </div>
            </SettingsSectionContainer>
          )}

          {activeSectionId === "security" && (
            <SettingsSectionContainer
              id="security"
              title="Security & Auth"
              description="Identity verification, signup, sessions, and allowed widget origins."
              statusLabel={statusBySection.security?.label}
              statusTone={statusBySection.security?.tone}
            >
              <div className="space-y-6">
                <SecuritySettingsSection workspaceId={activeWorkspace._id} />

                {isAdmin && (
                  <div id="signup-auth" tabIndex={-1}>
                    <SignupAuthSection
                      signupMode={signupMode}
                      setSignupMode={setSignupMode}
                      allowedDomains={allowedDomains}
                      setAllowedDomains={setAllowedDomains}
                      isSavingSignup={isSavingSignup}
                      onSave={handleSaveSignupSettings}
                    />
                  </div>
                )}

                <div id="allowed-origins" tabIndex={-1}>
                  <Card className="p-6">
                    <div className="mb-4 flex items-center gap-2">
                      <Globe className="h-5 w-5" />
                      <h2 className="text-base font-medium">Allowed Origins</h2>
                    </div>
                    <p className="mb-4 text-sm text-muted-foreground">
                      Domains where your widget can be embedded. Leave empty to allow all origins
                      (not recommended for production).
                    </p>

                    <div className="mb-4 space-y-2">
                      {workspace?.allowedOrigins?.map((origin: string) => (
                        <div
                          key={origin}
                          className="flex items-center justify-between rounded-lg border bg-surface px-3 py-2"
                        >
                          <code className="font-mono text-sm">{origin}</code>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveOrigin(origin)}
                            className="text-destructive hover:text-destructive"
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                      {(!workspace?.allowedOrigins || workspace.allowedOrigins.length === 0) && (
                        <p className="text-sm italic text-muted-foreground">
                          No origins configured (all origins allowed)
                        </p>
                      )}
                    </div>

                    <div className="flex gap-2">
                      <Input
                        value={newOrigin}
                        onChange={(e) => setNewOrigin(e.target.value)}
                        placeholder="https://example.com"
                        className="flex-1"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleAddOrigin();
                        }}
                      />
                      <Button onClick={handleAddOrigin} disabled={!newOrigin.trim()}>
                        Add Origin
                      </Button>
                    </div>
                  </Card>
                </div>
              </div>
            </SettingsSectionContainer>
          )}

          {activeSectionId === "audit-logs" && (
            <SettingsSectionContainer
              id="audit-logs"
              title="Audit Logs"
              description="Security events and compliance history for this workspace."
              statusLabel={statusBySection["audit-logs"]?.label}
              statusTone={statusBySection["audit-logs"]?.tone}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Inspect recent workspace actions inline or open the full interactive log
                    explorer.
                  </p>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/audit-logs">
                      Open full log explorer
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
                <AuditLogViewer workspaceId={activeWorkspace._id} />
              </div>
            </SettingsSectionContainer>
          )}

          {activeSectionId === "notifications" && (
            <SettingsSectionContainer
              id="notifications"
              title="Notifications"
              description="Manage personal and workspace notification defaults."
              statusLabel={statusBySection.notifications?.label}
              statusTone={statusBySection.notifications?.tone}
            >
              <NotificationSettingsSection workspaceId={activeWorkspace._id} isAdmin={isAdmin} />
            </SettingsSectionContainer>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage(): React.JSX.Element {
  return (
    <AppLayout>
      <Suspense fallback={null}>
        <SettingsContent />
      </Suspense>
    </AppLayout>
  );
}
