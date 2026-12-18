import { createHmac } from "node:crypto";
import { resolveServerConvexUrl, runServerQueryAsUser, serverQueryRef } from "@/lib/convex/server";

/**
 * answel supports its own customers with answel (#56). The app shows the widget of the support
 * workspace to signed-in members and identifies them with the identity verification of the
 * widget (docs: "Identify contacts"). Server only: the HMAC secret never reaches the browser.
 *
 * Runtime configuration (Coolify, no rebuild). Either one missing turns the widget off:
 * - ANSWEL_SUPPORT_WORKSPACE_ID: id of the support workspace on this backend
 * - ANSWEL_SUPPORT_IDENTITY_SECRET: HMAC secret of that workspace (Settings > Security)
 */

export type SupportConfig = { workspaceId: string; identitySecret: string };

export function readSupportConfig(
  env: Record<string, string | undefined> = process.env
): SupportConfig | null {
  const workspaceId = env.ANSWEL_SUPPORT_WORKSPACE_ID?.trim();
  const identitySecret = env.ANSWEL_SUPPORT_IDENTITY_SECRET?.trim();
  if (!workspaceId || !identitySecret) {
    return null;
  }
  return { workspaceId, identitySecret };
}

/** HMAC-SHA256 of the user id, lowercase hex: what the widget checks as `userHash`. */
export function computeUserHash(userId: string, secret: string): string {
  return createHmac("sha256", secret).update(userId).digest("hex");
}

type CurrentUser = {
  user: {
    _id: string;
    email?: string;
    name?: string;
    workspaceId?: string;
    role?: string;
    createdAt?: number;
  } | null;
  workspaces: Array<{ _id: string; name: string; role?: string }>;
} | null;

type BillingStatus = {
  status: string;
  seats?: { members?: number };
  founder?: { current?: boolean };
};

function resolvePlanLabel(billing: BillingStatus): string {
  if (billing.status === "none") {
    return "none";
  }
  if (billing.status === "trialing" || billing.status === "trial_expired") {
    return "trial";
  }
  return billing.founder?.current ? "founder" : "standard";
}

const CURRENT_USER_REF = serverQueryRef<Record<string, never>, CurrentUser>("auth:currentUser");
const BILLING_STATUS_REF = serverQueryRef<{ workspaceId: string }, BillingStatus>(
  "billing/subscriptions:getBillingStatus"
);

export type SupportIdentity = {
  convexUrl: string;
  workspaceId: string;
  user: {
    userId: string;
    email?: string;
    name?: string;
    userHash: string;
    customAttributes: Record<string, string | number>;
  };
};

/**
 * Identity of the caller, read from the backend with the caller's own token. The workspace the
 * member is working in comes from the browser, but only counts when the member belongs to it.
 */
export async function buildSupportIdentity(
  config: SupportConfig,
  authToken: string,
  requestedWorkspaceId: string | undefined
): Promise<SupportIdentity | null> {
  const current = await runServerQueryAsUser(CURRENT_USER_REF, {}, authToken);
  if (!current?.user) {
    return null;
  }
  const workspace =
    current.workspaces.find((candidate) => candidate._id === requestedWorkspaceId) ??
    current.workspaces.find((candidate) => candidate._id === current.user?.workspaceId) ??
    current.workspaces[0];

  const customAttributes: Record<string, string | number> = {};
  if (typeof current.user.createdAt === "number" && Number.isFinite(current.user.createdAt)) {
    customAttributes.signedUpAt = new Date(current.user.createdAt).toISOString().slice(0, 10);
  }
  if (workspace) {
    customAttributes.workspace = workspace.name;
    customAttributes.workspaceId = workspace._id;
    try {
      const billing = await runServerQueryAsUser(
        BILLING_STATUS_REF,
        { workspaceId: workspace._id },
        authToken
      );
      customAttributes.plan = resolvePlanLabel(billing);
      customAttributes.subscriptionStatus = billing.status;
      if (typeof billing.seats?.members === "number") {
        customAttributes.memberCount = billing.seats.members;
      }
    } catch {
      // Billing unreadable: support still sees who writes.
    }
  }

  const role = workspace?.role ?? current.user.role;
  if (role) {
    customAttributes.role = role;
  }

  return {
    convexUrl: await resolveServerConvexUrl(),
    workspaceId: config.workspaceId,
    user: {
      userId: current.user._id,
      email: current.user.email,
      name: current.user.name,
      userHash: computeUserHash(current.user._id, config.identitySecret),
      customAttributes,
    },
  };
}
