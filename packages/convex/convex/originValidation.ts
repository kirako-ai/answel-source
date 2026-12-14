import { v } from "convex/values";
import { QueryCtx, MutationCtx } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { createError } from "./utils/errors";

/**
 * Platform a mobile SDK declares on the call (`clientPlatform`, or `device.platform`).
 * A client can set this itself: the allowlist stops the web widget on a third-party
 * site, which always sends its page origin. It does not authenticate the caller.
 */
export const clientPlatformValidator = v.optional(v.union(v.literal("ios"), v.literal("android")));

export type MobileClientPlatform = "ios" | "android";

export function mobileClientPlatform(
  ...candidates: Array<string | undefined>
): MobileClientPlatform | undefined {
  for (const candidate of candidates) {
    if (candidate === "ios" || candidate === "android") {
      return candidate;
    }
  }
  return undefined;
}

/** A non-empty string is a web origin the caller chose to send. */
export function hasWebOrigin(origin: string | undefined): origin is string {
  return typeof origin === "string" && origin.trim().length > 0;
}

function parseHttpOrigin(value: string): URL | null {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function matchesAllowedOrigin(origin: string, allowed: string): boolean {
  const parsedOrigin = parseHttpOrigin(origin);
  if (!parsedOrigin) {
    return false;
  }

  const normalizedAllowed = allowed.trim();
  if (!normalizedAllowed) {
    return false;
  }

  // Wildcard host entry (e.g. "*.example.com")
  if (normalizedAllowed.startsWith("*.")) {
    const domain = normalizedAllowed.slice(2).trim().toLowerCase();
    if (!domain || domain.includes("/") || domain.includes(":")) {
      return false;
    }

    const host = parsedOrigin.hostname.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  }

  const parsedAllowed = parseHttpOrigin(normalizedAllowed);
  if (!parsedAllowed) {
    return false;
  }

  return parsedOrigin.origin === parsedAllowed.origin;
}

/**
 * Validates that the request origin is allowed for the given workspace.
 *
 * When the workspace has a non-empty `allowedOrigins` list, a web origin
 * must match one of the configured entries. A missing origin is rejected,
 * except for a mobile SDK (`ios` or `android`) which has no page origin.
 * An origin that is present and not allowed is rejected even if the caller
 * also claims to be mobile.
 *
 * When no allowlist is configured (empty or undefined), all origins are
 * permitted for development convenience.
 *
 * @returns `{ valid: true }` when the origin is acceptable, or
 *          `{ valid: false, reason: string }` when it should be rejected.
 */
export async function validateVisitorOrigin(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  origin: string | undefined,
  clientPlatform?: string
): Promise<{ valid: true } | { valid: false; reason: string }> {
  const workspace = await ctx.db.get(workspaceId);
  if (!workspace) {
    return { valid: false, reason: "Workspace not found" };
  }

  const allowedOrigins = workspace.allowedOrigins as string[] | undefined;

  // No allowlist configured — allow everything (dev mode)
  if (!allowedOrigins || allowedOrigins.length === 0) {
    return { valid: true };
  }

  // Allowlist is configured but the caller sent no web origin.
  // Mobile SDKs have none; a browser call still must send one.
  if (!hasWebOrigin(origin)) {
    if (mobileClientPlatform(clientPlatform)) {
      return { valid: true };
    }
    return {
      valid: false,
      reason: "Origin header is required when allowed origins are configured",
    };
  }

  const parsedOrigin = parseHttpOrigin(origin);
  if (!parsedOrigin) {
    return { valid: false, reason: "Origin must be a valid http(s) origin" };
  }

  const isAllowed = allowedOrigins.some((allowed) =>
    matchesAllowedOrigin(parsedOrigin.origin, allowed)
  );

  if (!isAllowed) {
    return { valid: false, reason: "Origin not in allowed list" };
  }

  return { valid: true };
}

/**
 * Convenience wrapper that throws a ConvexError when the origin is not
 * allowed. Use inside visitor-facing mutations/queries that should be
 * gated behind origin validation.
 */
/**
 * Platform to pass to origin checks. A declared `ios` or `android` wins.
 * When the call has no web origin and no declared platform, the platform
 * stored on the session at boot is used, so a later call (heartbeat, identify)
 * from that mobile session is not blocked.
 */
export async function platformForOriginCheck(
  ctx: QueryCtx | MutationCtx,
  args: {
    origin: string | undefined;
    clientPlatform?: string;
    devicePlatform?: string;
    sessionToken?: string;
  }
): Promise<MobileClientPlatform | undefined> {
  const declared = mobileClientPlatform(args.clientPlatform, args.devicePlatform);
  if (declared || hasWebOrigin(args.origin) || !args.sessionToken) {
    return declared;
  }
  const sessionToken = args.sessionToken;

  const session = await ctx.db
    .query("widgetSessions")
    .withIndex("by_token", (q) => q.eq("token", sessionToken))
    .first();
  return mobileClientPlatform(session?.devicePlatform);
}

export async function requireValidOrigin(
  ctx: QueryCtx | MutationCtx,
  workspaceId: Id<"workspaces">,
  origin: string | undefined,
  clientPlatform?: string
): Promise<void> {
  const result = await validateVisitorOrigin(ctx, workspaceId, origin, clientPlatform);
  if (!result.valid) {
    throw createError("PERMISSION_DENIED", `Origin validation failed: ${result.reason}`);
  }
}
