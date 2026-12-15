export type SettingsCategoryId = "workspace" | "channels" | "security-prefs";

export type CoreSettingsSectionId =
  | "workspace"
  | "team-members"
  | "billing"
  | "data-privacy"
  | "messenger"
  | "email"
  | "security"
  | "audit-logs"
  | "notifications";

export type LegacySettingsSectionId =
  | "signup-auth"
  | "allowed-origins"
  | "help-center-access"
  | "messenger-customization"
  | "messenger-home"
  | "automation"
  | "ai-agent"
  | "visitor-agent"
  | "email-channel"
  | "email-domains"
  | "api-keys"
  | "webhooks"
  | "connected-apps"
  | "push-credentials"
  | "mobile-push"
  | "mobile-devices"
  | "installations";

export type SettingsSectionId = CoreSettingsSectionId | LegacySettingsSectionId;

export interface SettingsSectionConfig {
  id: CoreSettingsSectionId;
  label: string;
  description: string;
  category: SettingsCategoryId;
  keywords: string[];
  defaultExpanded: boolean;
  priority: number;
  mobileOrder: number;
}

export interface SettingsMovedNotice {
  id: string;
  title: string;
  description: string;
  href: string;
  actionLabel: string;
}

export const SETTINGS_CATEGORY_LABELS: Record<SettingsCategoryId, string> = {
  workspace: "Workspace",
  channels: "Channels",
  "security-prefs": "Security & prefs",
};

export const SETTINGS_SECTION_CONFIG: SettingsSectionConfig[] = [
  {
    id: "workspace",
    label: "Workspace",
    description: "Name, ID, and workspace identity details",
    category: "workspace",
    keywords: ["workspace", "id", "identity", "name"],
    defaultExpanded: true,
    priority: 1,
    mobileOrder: 1,
  },
  {
    id: "team-members",
    label: "Team",
    description: "Invite teammates and manage member roles",
    category: "workspace",
    keywords: ["team", "members", "invite", "roles", "ownership"],
    defaultExpanded: false,
    priority: 2,
    mobileOrder: 2,
  },
  {
    id: "billing",
    label: "Billing",
    description: "Trial, subscription, payment method, and invoices",
    category: "workspace",
    keywords: ["billing", "subscription", "trial", "plan", "invoice", "payment", "stripe"],
    defaultExpanded: false,
    priority: 3,
    mobileOrder: 3,
  },
  {
    id: "data-privacy",
    label: "Data & Privacy",
    description: "Export all workspace data or delete the workspace",
    category: "workspace",
    keywords: ["data", "privacy", "export", "delete", "gdpr", "rgpd", "erase", "json"],
    defaultExpanded: false,
    priority: 4,
    mobileOrder: 4,
  },
  {
    id: "messenger",
    label: "Messenger & Home",
    description: "Branding, theme, launcher, home cards, CSAT rating, and self-serve rules",
    category: "channels",
    keywords: [
      "messenger",
      "home",
      "branding",
      "theme",
      "launcher",
      "colors",
      "welcome",
      "cards",
      "automation",
      "self-serve",
      "rules",
      "rating",
      "csat",
      "satisfaction",
      "feedback",
      "collect email",
      "reply time",
      "suggest articles",
    ],
    defaultExpanded: false,
    priority: 5,
    mobileOrder: 5,
  },
  {
    id: "email",
    label: "Email & Domains",
    description: "Inbox email, sending domains, and campaign senders",
    category: "channels",
    keywords: [
      "email",
      "domain",
      "dns",
      "spf",
      "dkim",
      "forwarding",
      "signature",
      "sender",
      "campaign",
    ],
    defaultExpanded: false,
    priority: 6,
    mobileOrder: 6,
  },
  {
    id: "security",
    label: "Security & Auth",
    description: "Identity verification, signup, sessions, and allowed origins",
    category: "security-prefs",
    keywords: [
      "security",
      "signup",
      "auth",
      "otp",
      "hmac",
      "identity",
      "sessions",
      "origin",
      "domain",
      "cors",
    ],
    defaultExpanded: false,
    priority: 7,
    mobileOrder: 7,
  },
  {
    id: "audit-logs",
    label: "Audit Logs",
    description: "Security events for this workspace",
    category: "security-prefs",
    keywords: ["audit", "logs", "history", "security", "export"],
    defaultExpanded: false,
    priority: 8,
    mobileOrder: 8,
  },
  {
    id: "notifications",
    label: "Notifications",
    description: "Manage personal and workspace notification defaults",
    category: "security-prefs",
    keywords: ["notifications", "email", "push", "sound", "browser"],
    defaultExpanded: false,
    priority: 9,
    mobileOrder: 9,
  },
];

const CORE_ALIASES: Record<string, { sectionId: CoreSettingsSectionId; scrollId: string }> = {
  workspace: { sectionId: "workspace", scrollId: "workspace" },
  billing: { sectionId: "billing", scrollId: "billing" },
  "data-privacy": { sectionId: "data-privacy", scrollId: "data-privacy" },
  "team-members": { sectionId: "team-members", scrollId: "team-members" },
  team: { sectionId: "team-members", scrollId: "team-members" },
  messenger: { sectionId: "messenger", scrollId: "messenger" },
  "messenger-customization": { sectionId: "messenger", scrollId: "messenger-customization" },
  "messenger-home": { sectionId: "messenger", scrollId: "messenger-home" },
  "messenger-automation": { sectionId: "messenger", scrollId: "messenger-automation" },
  automation: { sectionId: "messenger", scrollId: "messenger-automation" },
  rating: { sectionId: "messenger", scrollId: "messenger-automation" },
  csat: { sectionId: "messenger", scrollId: "messenger-automation" },
  email: { sectionId: "email", scrollId: "email" },
  "email-channel": { sectionId: "email", scrollId: "email-channel" },
  "email-domains": { sectionId: "email", scrollId: "email-domains" },
  security: { sectionId: "security", scrollId: "security" },
  "signup-auth": { sectionId: "security", scrollId: "signup-auth" },
  "allowed-origins": { sectionId: "security", scrollId: "allowed-origins" },
  "audit-logs": { sectionId: "audit-logs", scrollId: "audit-logs" },
  notifications: { sectionId: "notifications", scrollId: "notifications" },
};

const MOVED: Record<string, Omit<SettingsMovedNotice, "id">> = {
  "ai-agent": {
    title: "AI Agent has a dedicated hub",
    description:
      "Sources, confidence, handoff, and the visitor agent now live on the AI Agent page.",
    href: "/ai-agent",
    actionLabel: "Open AI Agent",
  },
  "visitor-agent": {
    title: "Visitor agent has a dedicated hub",
    description: "Visitor qualification now lives with the AI Agent.",
    href: "/ai-agent",
    actionLabel: "Open AI Agent",
  },
  "api-keys": {
    title: "API keys moved to Developers",
    description: "Keys for the answel API now live in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  webhooks: {
    title: "Webhooks moved to Developers",
    description: "Event delivery now lives in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  "connected-apps": {
    title: "Connected apps moved to Developers",
    description: "OAuth apps such as claude.ai or ChatGPT now live in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  "push-credentials": {
    title: "Mobile push moved to Developers",
    description: "Firebase and Apple push credentials now live in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  "mobile-push": {
    title: "Mobile push moved to Developers",
    description: "Firebase and Apple push credentials now live in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  "mobile-devices": {
    title: "Mobile devices moved to Developers",
    description: "SDK-connected devices now live in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  installations: {
    title: "Install guides moved to Developers",
    description: "Widget and SDK setup now live in the Developers hub.",
    href: "/developers",
    actionLabel: "Open Developers",
  },
  "help-center-access": {
    title: "Help Center access moved to Knowledge",
    description: "The public address and who can read it now live with the help center site.",
    href: "/knowledge?tab=site",
    actionLabel: "Open Knowledge",
  },
};

export function resolveSettingsLocation(
  raw: string
):
  | { kind: "section"; sectionId: CoreSettingsSectionId; scrollId: string }
  | { kind: "moved"; notice: SettingsMovedNotice }
  | null {
  const alias = CORE_ALIASES[raw];
  if (alias) return { kind: "section", ...alias };
  const moved = MOVED[raw];
  if (moved) return { kind: "moved", notice: { id: raw, ...moved } };
  return null;
}
