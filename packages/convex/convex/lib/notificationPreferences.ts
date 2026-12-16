export const DEFAULT_NEW_VISITOR_MESSAGE_EMAIL = true;
export const DEFAULT_NEW_VISITOR_MESSAGE_PUSH = true;
// A mention is addressed to one member: on by default on both channels (#187)
export const DEFAULT_MENTION_EMAIL = true;
export const DEFAULT_MENTION_PUSH = true;
// An assignment is addressed to one member: on by default on both channels (#390)
export const DEFAULT_ASSIGNMENT_EMAIL = true;
export const DEFAULT_ASSIGNMENT_PUSH = true;

/** Events a member can turn on or off per channel. */
export type NotificationPreferenceEvent = "newVisitorMessage" | "mention" | "assignment";

export type ChannelPreference = {
  email: boolean;
  push: boolean;
};

export type NewVisitorMessagePreference = ChannelPreference;

type ChannelOverride = {
  email?: boolean;
  push?: boolean;
};

export type NotificationEventOverrides = Partial<
  Record<NotificationPreferenceEvent, ChannelOverride>
>;

export type NotificationPreferenceLike = {
  muted?: boolean | null;
  events?: NotificationEventOverrides | null;
};

export type WorkspaceNotificationDefaultsLike = {
  events?: NotificationEventOverrides | null;
};

const BUILT_IN_DEFAULTS: Record<NotificationPreferenceEvent, ChannelPreference> = {
  newVisitorMessage: {
    email: DEFAULT_NEW_VISITOR_MESSAGE_EMAIL,
    push: DEFAULT_NEW_VISITOR_MESSAGE_PUSH,
  },
  mention: { email: DEFAULT_MENTION_EMAIL, push: DEFAULT_MENTION_PUSH },
  assignment: { email: DEFAULT_ASSIGNMENT_EMAIL, push: DEFAULT_ASSIGNMENT_PUSH },
};

export function resolveWorkspaceEventDefaults(
  defaultsDoc: WorkspaceNotificationDefaultsLike | null | undefined,
  event: NotificationPreferenceEvent
): ChannelPreference {
  return {
    email: defaultsDoc?.events?.[event]?.email ?? BUILT_IN_DEFAULTS[event].email,
    push: defaultsDoc?.events?.[event]?.push ?? BUILT_IN_DEFAULTS[event].push,
  };
}

/**
 * A member's own choice wins over the workspace default. "Mute all notifications" turns every
 * channel off, e-mail included (decision of 2026-12-11, #187).
 */
export function resolveMemberEventPreference(
  preferenceDoc: NotificationPreferenceLike | null | undefined,
  workspaceDefaults: ChannelPreference,
  event: NotificationPreferenceEvent
): ChannelPreference {
  if (preferenceDoc?.muted) {
    return { email: false, push: false };
  }
  return {
    email: preferenceDoc?.events?.[event]?.email ?? workspaceDefaults.email,
    push: preferenceDoc?.events?.[event]?.push ?? workspaceDefaults.push,
  };
}

export function resolveWorkspaceNewVisitorMessageDefaults(
  defaultsDoc?: WorkspaceNotificationDefaultsLike | null
): NewVisitorMessagePreference {
  return resolveWorkspaceEventDefaults(defaultsDoc, "newVisitorMessage");
}

export function resolveMemberNewVisitorMessagePreference(
  preferenceDoc: NotificationPreferenceLike | null | undefined,
  workspaceDefaults: NewVisitorMessagePreference
): NewVisitorMessagePreference {
  return resolveMemberEventPreference(preferenceDoc, workspaceDefaults, "newVisitorMessage");
}
