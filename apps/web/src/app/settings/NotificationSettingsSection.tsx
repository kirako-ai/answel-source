"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { Button, SettingGroup, SettingRow, Switch } from "@answel/ui";
import { normalizeUnknownError, type ErrorFeedbackMessage } from "@answel/web-shared";
import type { Id } from "@answel/convex/dataModel";
import {
  broadcastInboxCuePreferencesUpdated,
  loadInboxCuePreferences,
  saveInboxCuePreferences,
} from "@/lib/inboxNotificationCues";
import { ErrorFeedbackBanner } from "@/components/ErrorFeedbackBanner";
import { useNotificationSettingsSectionConvex } from "./hooks/useSettingsSectionsConvex";

interface NotificationSettingsSectionProps {
  workspaceId?: Id<"workspaces">;
  isAdmin: boolean;
}

export function NotificationSettingsSection({
  workspaceId,
  isAdmin,
}: NotificationSettingsSectionProps): React.JSX.Element | null {
  const { myPreferences, updateMyPreferences, updateWorkspaceDefaults, workspaceDefaults } =
    useNotificationSettingsSectionConvex(workspaceId, isAdmin);

  const [myEmailEnabled, setMyEmailEnabled] = useState(true);
  const [myPushEnabled, setMyPushEnabled] = useState(true);
  const [myMentionEmailEnabled, setMyMentionEmailEnabled] = useState(true);
  const [myMentionPushEnabled, setMyMentionPushEnabled] = useState(true);
  const [myAssignmentEmailEnabled, setMyAssignmentEmailEnabled] = useState(true);
  const [myAssignmentPushEnabled, setMyAssignmentPushEnabled] = useState(true);
  const [savingMine, setSavingMine] = useState(false);

  const [defaultEmailEnabled, setDefaultEmailEnabled] = useState(true);
  const [defaultPushEnabled, setDefaultPushEnabled] = useState(true);
  const [defaultMentionEmailEnabled, setDefaultMentionEmailEnabled] = useState(true);
  const [defaultMentionPushEnabled, setDefaultMentionPushEnabled] = useState(true);
  const [defaultAssignmentEmailEnabled, setDefaultAssignmentEmailEnabled] = useState(true);
  const [defaultAssignmentPushEnabled, setDefaultAssignmentPushEnabled] = useState(true);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [browserNotificationsEnabled, setBrowserNotificationsEnabled] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [savingCues, setSavingCues] = useState(false);
  const [errorFeedback, setErrorFeedback] = useState<ErrorFeedbackMessage | null>(null);

  useEffect(() => {
    if (myPreferences) {
      setMyEmailEnabled(myPreferences.effective.newVisitorMessageEmail);
      setMyPushEnabled(myPreferences.effective.newVisitorMessagePush);
      setMyMentionEmailEnabled(myPreferences.effective.mentionEmail);
      setMyMentionPushEnabled(myPreferences.effective.mentionPush);
      setMyAssignmentEmailEnabled(myPreferences.effective.assignmentEmail);
      setMyAssignmentPushEnabled(myPreferences.effective.assignmentPush);
    }
  }, [myPreferences]);

  useEffect(() => {
    if (workspaceDefaults) {
      setDefaultEmailEnabled(workspaceDefaults.newVisitorMessageEmail);
      setDefaultPushEnabled(workspaceDefaults.newVisitorMessagePush);
      setDefaultMentionEmailEnabled(workspaceDefaults.mentionEmail);
      setDefaultMentionPushEnabled(workspaceDefaults.mentionPush);
      setDefaultAssignmentEmailEnabled(workspaceDefaults.assignmentEmail);
      setDefaultAssignmentPushEnabled(workspaceDefaults.assignmentPush);
    }
  }, [workspaceDefaults]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const cuePreferences = loadInboxCuePreferences(window.localStorage);
    setBrowserNotificationsEnabled(cuePreferences.browserNotifications);
    setSoundEnabled(cuePreferences.sound);
  }, []);

  if (!workspaceId) {
    return null;
  }

  const handleSaveMyPreferences = async () => {
    if (!workspaceId) {
      return;
    }
    setErrorFeedback(null);

    setSavingMine(true);
    try {
      await updateMyPreferences({
        workspaceId,
        newVisitorMessageEmail: myEmailEnabled,
        newVisitorMessagePush: myPushEnabled,
        mentionEmail: myMentionEmailEnabled,
        mentionPush: myMentionPushEnabled,
        assignmentEmail: myAssignmentEmailEnabled,
        assignmentPush: myAssignmentPushEnabled,
      });
    } catch (error) {
      setErrorFeedback(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to save notification preferences",
          nextAction: "Review preference toggles and try again.",
        })
      );
    } finally {
      setSavingMine(false);
    }
  };

  const handleSaveWorkspaceDefaults = async () => {
    if (!workspaceId) {
      return;
    }
    setErrorFeedback(null);

    setSavingDefaults(true);
    try {
      await updateWorkspaceDefaults({
        workspaceId,
        newVisitorMessageEmail: defaultEmailEnabled,
        newVisitorMessagePush: defaultPushEnabled,
        mentionEmail: defaultMentionEmailEnabled,
        mentionPush: defaultMentionPushEnabled,
        assignmentEmail: defaultAssignmentEmailEnabled,
        assignmentPush: defaultAssignmentPushEnabled,
      });
    } catch (error) {
      setErrorFeedback(
        normalizeUnknownError(error, {
          fallbackMessage: "Failed to save workspace notification defaults",
          nextAction: "Review workspace defaults and try again.",
        })
      );
    } finally {
      setSavingDefaults(false);
    }
  };

  const handleSaveCuePreferences = async () => {
    if (typeof window === "undefined") {
      return;
    }

    setSavingCues(true);
    try {
      if (
        browserNotificationsEnabled &&
        "Notification" in window &&
        Notification.permission === "default"
      ) {
        await Notification.requestPermission();
      }

      saveInboxCuePreferences(
        {
          browserNotifications: browserNotificationsEnabled,
          sound: soundEnabled,
        },
        window.localStorage
      );
      broadcastInboxCuePreferencesUpdated(window);
    } finally {
      setSavingCues(false);
    }
  };

  return (
    <div className="space-y-4">
      {errorFeedback ? <ErrorFeedbackBanner feedback={errorFeedback} /> : null}

      <SettingGroup
        title="My Message Notifications"
        description="Configure which message events notify you and which channels are used."
        icon={<Bell />}
      >
        <SettingRow label="Email me on new visitor messages" htmlFor="notify-visitor-email">
          <Switch
            id="notify-visitor-email"
            checked={myEmailEnabled}
            onCheckedChange={setMyEmailEnabled}
          />
        </SettingRow>
        <SettingRow label="Send push on new visitor messages" htmlFor="notify-visitor-push">
          <Switch
            id="notify-visitor-push"
            checked={myPushEnabled}
            onCheckedChange={setMyPushEnabled}
          />
        </SettingRow>
        <SettingRow
          label="Email me when a teammate mentions me in a note"
          htmlFor="notify-mention-email"
        >
          <Switch
            id="notify-mention-email"
            checked={myMentionEmailEnabled}
            onCheckedChange={setMyMentionEmailEnabled}
            data-testid="notification-mention-email"
          />
        </SettingRow>
        <SettingRow
          label="Send push when a teammate mentions me in a note"
          htmlFor="notify-mention-push"
        >
          <Switch
            id="notify-mention-push"
            checked={myMentionPushEnabled}
            onCheckedChange={setMyMentionPushEnabled}
            data-testid="notification-mention-push"
          />
        </SettingRow>
        <SettingRow
          label="Email me when a conversation or ticket is assigned to me"
          htmlFor="notify-assignment-email"
        >
          <Switch
            id="notify-assignment-email"
            checked={myAssignmentEmailEnabled}
            onCheckedChange={setMyAssignmentEmailEnabled}
            data-testid="notification-assignment-email"
          />
        </SettingRow>
        <SettingRow
          label="Send push when a conversation or ticket is assigned to me"
          htmlFor="notify-assignment-push"
        >
          <Switch
            id="notify-assignment-push"
            checked={myAssignmentPushEnabled}
            onCheckedChange={setMyAssignmentPushEnabled}
            data-testid="notification-assignment-push"
          />
        </SettingRow>
        <div className="flex justify-end px-5 py-4">
          <Button onClick={handleSaveMyPreferences} disabled={savingMine}>
            {savingMine ? "Saving..." : "Save My Preferences"}
          </Button>
        </div>
      </SettingGroup>

      <SettingGroup
        title="Web Inbox Attention Cues"
        description="Control optional browser/sound cues for new inbox activity while you are away from the active thread."
        headingLevel={3}
      >
        <SettingRow label="Browser notifications" htmlFor="notify-browser">
          <Switch
            id="notify-browser"
            checked={browserNotificationsEnabled}
            onCheckedChange={setBrowserNotificationsEnabled}
          />
        </SettingRow>
        <SettingRow label="Play sound cue" htmlFor="notify-sound">
          <Switch id="notify-sound" checked={soundEnabled} onCheckedChange={setSoundEnabled} />
        </SettingRow>
        <div className="flex justify-end px-5 py-4">
          <Button onClick={handleSaveCuePreferences} disabled={savingCues}>
            {savingCues ? "Saving..." : "Save Web Cue Preferences"}
          </Button>
        </div>
      </SettingGroup>

      {isAdmin ? (
        <SettingGroup
          title="Workspace Defaults"
          description="New members use these defaults until they configure their own preferences."
          headingLevel={3}
        >
          <SettingRow label="Default: email on new visitor messages" htmlFor="notify-default-email">
            <Switch
              id="notify-default-email"
              checked={defaultEmailEnabled}
              onCheckedChange={setDefaultEmailEnabled}
            />
          </SettingRow>
          <SettingRow label="Default: push on new visitor messages" htmlFor="notify-default-push">
            <Switch
              id="notify-default-push"
              checked={defaultPushEnabled}
              onCheckedChange={setDefaultPushEnabled}
            />
          </SettingRow>
          <SettingRow label="Default: email on mentions in notes" htmlFor="notify-default-mention-email">
            <Switch
              id="notify-default-mention-email"
              checked={defaultMentionEmailEnabled}
              onCheckedChange={setDefaultMentionEmailEnabled}
            />
          </SettingRow>
          <SettingRow label="Default: push on mentions in notes" htmlFor="notify-default-mention-push">
            <Switch
              id="notify-default-mention-push"
              checked={defaultMentionPushEnabled}
              onCheckedChange={setDefaultMentionPushEnabled}
            />
          </SettingRow>
          <SettingRow label="Default: email on assignments" htmlFor="notify-default-assignment-email">
            <Switch
              id="notify-default-assignment-email"
              checked={defaultAssignmentEmailEnabled}
              onCheckedChange={setDefaultAssignmentEmailEnabled}
            />
          </SettingRow>
          <SettingRow label="Default: push on assignments" htmlFor="notify-default-assignment-push">
            <Switch
              id="notify-default-assignment-push"
              checked={defaultAssignmentPushEnabled}
              onCheckedChange={setDefaultAssignmentPushEnabled}
            />
          </SettingRow>
          <div className="flex justify-end px-5 py-4">
            <Button onClick={handleSaveWorkspaceDefaults} disabled={savingDefaults}>
              {savingDefaults ? "Saving..." : "Save Workspace Defaults"}
            </Button>
          </div>
        </SettingGroup>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Push delivery also checks per-device token enablement when tokens are registered.
      </p>
    </div>
  );
}
