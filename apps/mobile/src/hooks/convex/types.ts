import type { Id } from "@answel/convex/dataModel";

export type MobileWorkspaceRole = "owner" | "admin" | "agent" | "viewer";
export type MobileConversationStatus = "open" | "closed" | "snoozed";

export interface MobileAuthUser {
  _id: Id<"users">;
  email: string;
  name?: string;
  workspaceId: Id<"workspaces">;
  role: MobileWorkspaceRole;
  avatarUrl?: string;
}

export interface MobileWorkspace {
  _id: Id<"workspaces">;
  name: string;
  role: MobileWorkspaceRole;
  allowedOrigins?: string[];
}

export type MobileCurrentUserRecord = {
  user: MobileAuthUser | null;
  workspaces: MobileWorkspace[];
} | null;

export type HostedOnboardingStatus = "not_started" | "in_progress" | "completed";

export type HostedOnboardingView = {
  status: HostedOnboardingStatus;
  currentStep: number;
  completedSteps: string[];
  onboardingVerificationToken: string | null;
  verificationToken: string | null;
  verificationTokenIssuedAt: number | null;
  widgetVerifiedAt: number | null;
  isWidgetVerified: boolean;
  updatedAt: number | null;
};

export type HostedOnboardingState =
  | (HostedOnboardingView & {
      hasRecognizedInstall: boolean;
      latestDetectedAt: number | null;
      latestRecognizedDetectedAt: number | null;
      detectedIntegrationCount: number;
    })
  | null;

export type HostedOnboardingVerificationTokenResult = {
  token: string;
  issuedAt: number;
};

export type CompleteHostedOnboardingWidgetStepResult =
  | {
      success: true;
      status: "completed";
      currentStep: number;
      completedSteps: string[];
      updatedAt: number;
    }
  | {
      success: false;
      reason: "token_mismatch" | "not_verified";
    };

export type HostedOnboardingIntegrationSignal = {
  id: string;
  clientType: string;
  clientVersion: string | null;
  clientIdentifier: string | null;
  origin: string | null;
  currentUrl: string | null;
  devicePlatform: string | null;
  sessionCount: number;
  activeSessionCount: number;
  lastSeenAt: number;
  latestSessionExpiresAt: number;
  isActiveNow: boolean;
  matchesCurrentVerificationWindow: boolean;
};

export type HostedOnboardingIntegrationSignals = {
  tokenIssuedAt: number | null;
  hasRecognizedInstall: boolean;
  latestDetectedAt: number | null;
  latestRecognizedDetectedAt: number | null;
  integrations: HostedOnboardingIntegrationSignal[];
} | null;

export type MobileNotificationPreferencesRecord = {
  defaults: {
    newVisitorMessageEmail: boolean;
    newVisitorMessagePush: boolean;
  };
  overrides: {
    newVisitorMessageEmail: boolean | null;
    newVisitorMessagePush: boolean | null;
  };
  effective: {
    newVisitorMessageEmail: boolean;
    newVisitorMessagePush: boolean;
  };
  muted: boolean;
} | null;

export type MobileWorkspaceRecord = {
  _id: Id<"workspaces">;
  allowedOrigins?: string[];
  signupMode?: "invite-only" | "domain-allowlist";
  allowedDomains?: string[];
} | null;

export interface MobileWorkspaceMemberRecord {
  _id: Id<"workspaceMembers">;
  userId: Id<"users">;
  name?: string;
  email?: string;
  role: MobileWorkspaceRole;
}

export type InviteToWorkspaceResult = {
  status: "added" | "invited";
};

export type MobilePushTokenRecord = {
  _id: string;
};

// The member a conversation is assigned to (#180)
export interface MobileConversationAssignee {
  _id: Id<"users">;
  name: string | null;
  email: string | null;
  image: string | null;
}

export type MobileAssigneeView = "all" | "mine" | "unassigned";

export interface MobileConversationItem {
  _id: string;
  visitorId?: string;
  status: MobileConversationStatus;
  channel?: "chat" | "email";
  // Set on inbox search results (#185)
  match?: MobileSearchMatch | null;
  matchedContact?: boolean;
  assignee?: MobileConversationAssignee | null;
  lastMessageAt?: number;
  createdAt: number;
  unreadByAgent?: number;
  visitor: {
    name?: string;
    email?: string;
    readableId?: string;
  } | null;
  lastMessage: {
    content: string;
    senderType: string;
    createdAt: number;
    // Automatic translation (#69)
    translation?: { text: string } | null;
  } | null;
}

export type MobileInboxPageResult = {
  conversations: MobileConversationItem[];
  nextCursor: string | null;
};

// Inbox search (#185)
export interface MobileSearchMatch {
  messageId: string;
  snippet: string;
  senderType: string;
  createdAt: number;
}

export type MobileInboxSearchResult = {
  conversations: MobileConversationItem[];
  terms: string[];
  truncated: boolean;
};

export interface MobileTag {
  _id: Id<"tags">;
  name: string;
  color?: string;
}

// "all", "mine", "unassigned", or a member's id
export type MobileAssigneeFilter = MobileAssigneeView | Id<"users">;

export interface MobileInboxSearchState {
  text: string;
  status?: MobileConversationStatus;
  assignee: MobileAssigneeFilter;
  channel?: "chat" | "email";
  tagId?: Id<"tags">;
  lastMessageFrom?: number;
}

export type MobileConversationRecord = {
  _id: Id<"conversations">;
  visitorId?: Id<"visitors">;
  status: MobileConversationStatus;
  assignee?: MobileConversationAssignee | null;
};

export type MobileVisitorRecord = {
  _id: Id<"visitors">;
  name?: string;
  email?: string;
  readableId?: string;
  location?: { city?: string; country?: string };
  device?: { browser?: string; os?: string };
} | null;

export interface MobileConversationMessage {
  _id: string;
  content: string;
  senderType: "user" | "visitor" | "agent" | "bot";
  createdAt: number;
  // Automatic translation (#69)
  translation?: { text: string; sourceLanguage: string; targetLanguage: string } | null;
  translationStatus?: "pending" | "failed";
}

/** An internal note in a conversation, for members only (#24), with its mentions (#187). */
export interface MobileConversationNote {
  _id: string;
  authorId: string;
  authorName: string;
  content: string;
  mentions?: Array<{ userId: string; name: string }>;
  createdAt: number;
}
