// Custom domain of the public help center (#190): `help.client.com` instead of
// `help.answel.com/<identifier>`. Each domain is a Cloudflare for SaaS custom hostname on the
// answel.com zone (lib/cloudflare.ts): the customer creates a CNAME to
// HELP_CENTER_CNAME_TARGET, Cloudflare issues the certificate and proxies to the web app, and
// the web app finds the workspace from the Host header (`resolveHostname`).

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalAction, internalMutation, internalQuery, query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { authAction, authQuery } from "./lib/authWrappers";
import {
  CloudflareError,
  createCustomHostname,
  customDomainState,
  deleteCustomHostname,
  getCloudflareConfig,
  getCustomHostname,
  isCustomHostnameActive,
  type CloudflareConfig,
  type CustomDomainState,
  type CustomHostnameState,
} from "./lib/cloudflare";
import { normalizeHostname, validateCustomHostname } from "./lib/customHostname";
import { normalizeHelpCenterSlug } from "./lib/helpCenterSlug";
import { logAudit } from "./auditLogs";
import {
  getShallowRunAfter,
  getShallowRunMutation,
  getShallowRunQuery,
} from "./notifications/functionRefs";
import { createError } from "./utils/errors";

const PERMISSION = "settings.workspace" as const;

/** Automatic status checks while a domain is pending: 1 min, 2, 4... up to 1 h, for 48 h. */
export const POLL_FIRST_DELAY_MS = 60_000;
export const POLL_MAX_DELAY_MS = 60 * 60_000;
export const POLL_WINDOW_MS = 48 * 60 * 60_000;

export function nextPollDelay(attempt: number): number {
  return Math.min(POLL_MAX_DELAY_MS, POLL_FIRST_DELAY_MS * 2 ** Math.max(0, attempt));
}

const NOT_CONFIGURED_MESSAGE = "Custom domains are not configured on this deployment.";

const recordValidator = v.object({
  purpose: v.union(v.literal("routing"), v.literal("ownership"), v.literal("certificate")),
  type: v.union(v.literal("CNAME"), v.literal("TXT")),
  name: v.string(),
  value: v.string(),
});

const stateValidator = v.object({
  cloudflareId: v.string(),
  status: v.string(),
  sslStatus: v.string(),
  records: v.array(recordValidator),
  verificationErrors: v.array(v.string()),
});

type DomainRow = Doc<"helpCenterCustomDomains">;

function requireCloudflare(): CloudflareConfig {
  const config = getCloudflareConfig();
  if (!config) {
    throw createError("CONFLICT", NOT_CONFIGURED_MESSAGE);
  }
  return config;
}

function cloudflareFailure(error: unknown, fallback: string): never {
  // The error carries Cloudflare's message and codes only, never the token
  console.error(fallback, error instanceof Error ? error.message : error);
  throw createError(
    "CONFLICT",
    error instanceof CloudflareError && error.status >= 400 && error.status < 500
      ? error.message
      : fallback
  );
}

// ---------------------------------------------------------------------------
// Refs (fixed, typed, as in emailDomains.ts)

type InternalQueryRef<Args extends Record<string, unknown>, Return> = FunctionReference<
  "query",
  "internal",
  Args,
  Return
>;
type InternalMutationRef<Args extends Record<string, unknown>, Return = unknown> =
  FunctionReference<"mutation", "internal", Args, Return>;
type InternalActionRef<Args extends Record<string, unknown>, Return = unknown> =
  FunctionReference<"action", "internal", Args, Return>;

type GetDomainArgs = { id: Id<"helpCenterCustomDomains"> };
const GET_DOMAIN_REF = makeFunctionReference<"query", GetDomainArgs, DomainRow | null>(
  "helpCenterDomains:getDomainInternal"
) as unknown as InternalQueryRef<GetDomainArgs, DomainRow | null>;

type ReserveArgs = { workspaceId: Id<"workspaces">; hostname: string; actorId: Id<"users"> };
const RESERVE_DOMAIN_REF = makeFunctionReference<
  "mutation",
  ReserveArgs,
  Id<"helpCenterCustomDomains">
>("helpCenterDomains:reserveDomain") as unknown as InternalMutationRef<
  ReserveArgs,
  Id<"helpCenterCustomDomains">
>;

type SaveStateArgs = { id: Id<"helpCenterCustomDomains">; state: CustomHostnameState };
const SAVE_STATE_REF = makeFunctionReference<"mutation", SaveStateArgs, unknown>(
  "helpCenterDomains:saveState"
) as unknown as InternalMutationRef<SaveStateArgs>;

type DeleteRowArgs = { id: Id<"helpCenterCustomDomains">; actorId?: Id<"users"> };
const DELETE_ROW_REF = makeFunctionReference<"mutation", DeleteRowArgs, unknown>(
  "helpCenterDomains:deleteDomainRow"
) as unknown as InternalMutationRef<DeleteRowArgs>;

type PollArgs = { id: Id<"helpCenterCustomDomains">; cloudflareId: string; attempt: number };
const POLL_DOMAIN_REF = makeFunctionReference<"action", PollArgs, unknown>(
  "helpCenterDomains:pollDomain"
) as unknown as InternalActionRef<PollArgs>;

// ---------------------------------------------------------------------------
// Settings

export type CustomDomainSettings = {
  configured: boolean;
  cnameTarget: string | null;
  domain: {
    _id: Id<"helpCenterCustomDomains">;
    hostname: string;
    state: CustomDomainState;
    status: string;
    sslStatus: string;
    records: DomainRow["records"];
    verificationErrors: string[];
    lastCheckedAt: number | null;
    createdAt: number;
    /** Automatic checks stop at this time if the domain is still pending. */
    checksUntil: number;
  } | null;
};

export const getSettings = authQuery({
  args: { workspaceId: v.id("workspaces") },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<CustomDomainSettings> => {
    const config = getCloudflareConfig();
    const row = await ctx.db
      .query("helpCenterCustomDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    return {
      configured: config !== null,
      cnameTarget: config?.cnameTarget ?? null,
      domain: row
        ? {
            _id: row._id,
            hostname: row.hostname,
            state: row.cloudflareId ? customDomainState(row) : "pending",
            status: row.status,
            sslStatus: row.sslStatus,
            records: row.records,
            verificationErrors: row.verificationErrors,
            lastCheckedAt: row.lastCheckedAt ?? null,
            createdAt: row.createdAt,
            checksUntil: row.createdAt + POLL_WINDOW_MS,
          }
        : null,
    };
  },
});

export const addDomain = authAction({
  args: { workspaceId: v.id("workspaces"), hostname: v.string() },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<Id<"helpCenterCustomDomains">> => {
    const config = requireCloudflare();
    const validation = validateCustomHostname(args.hostname, { cnameTarget: config.cnameTarget });
    if (!validation.valid) {
      throw createError("INVALID_INPUT", validation.reason);
    }

    // The row is reserved first: the hostname's uniqueness is checked in one transaction
    const id = await getShallowRunMutation(ctx)(RESERVE_DOMAIN_REF, {
      workspaceId: args.workspaceId,
      hostname: validation.hostname,
      actorId: ctx.user._id,
    });

    let state: CustomHostnameState;
    try {
      state = await createCustomHostname(config, validation.hostname);
    } catch (error) {
      await getShallowRunMutation(ctx)(DELETE_ROW_REF, { id });
      cloudflareFailure(error, "Cloudflare refused this domain.");
    }

    await getShallowRunMutation(ctx)(SAVE_STATE_REF, { id, state });
    if (!isCustomHostnameActive(state)) {
      await getShallowRunAfter(ctx)(POLL_FIRST_DELAY_MS, POLL_DOMAIN_REF, {
        id,
        cloudflareId: state.cloudflareId,
        attempt: 0,
      });
    }
    return id;
  },
});

export const checkDomain = authAction({
  args: { workspaceId: v.id("workspaces"), domainId: v.id("helpCenterCustomDomains") },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<CustomDomainState> => {
    const row = await getShallowRunQuery(ctx)(GET_DOMAIN_REF, { id: args.domainId });
    if (!row || row.workspaceId !== args.workspaceId || !row.cloudflareId) {
      throw createError("NOT_FOUND", "Domain not found");
    }
    const config = requireCloudflare();
    let state: CustomHostnameState;
    try {
      state = await getCustomHostname(config, row.cloudflareId);
    } catch (error) {
      cloudflareFailure(error, "Could not read the domain status.");
    }
    await getShallowRunMutation(ctx)(SAVE_STATE_REF, { id: row._id, state });
    return customDomainState(state);
  },
});

export const removeDomain = authAction({
  args: { workspaceId: v.id("workspaces"), domainId: v.id("helpCenterCustomDomains") },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<void> => {
    const row = await getShallowRunQuery(ctx)(GET_DOMAIN_REF, { id: args.domainId });
    if (!row || row.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Domain not found");
    }
    if (row.cloudflareId) {
      const config = requireCloudflare();
      try {
        await deleteCustomHostname(config, row.cloudflareId);
      } catch (error) {
        cloudflareFailure(error, "Could not remove the domain.");
      }
    }
    await getShallowRunMutation(ctx)(DELETE_ROW_REF, { id: row._id, actorId: ctx.user._id });
  },
});

// ---------------------------------------------------------------------------
// Public: routing of the web app (no sign-in, minimal answers)

/** Help center served at this hostname, when its custom domain is active. */
export const resolveHostname = query({
  args: { hostname: v.string() },
  handler: async (ctx, args): Promise<{ helpCenterSlug: string } | null> => {
    const hostname = normalizeHostname(args.hostname);
    if (!hostname || hostname.length > 253) {
      return null;
    }
    const row = await ctx.db
      .query("helpCenterCustomDomains")
      .withIndex("by_hostname", (q) => q.eq("hostname", hostname))
      .first();
    if (!row || !row.cloudflareId || !isCustomHostnameActive(row)) {
      return null;
    }
    const workspace = await ctx.db.get(row.workspaceId);
    return workspace?.helpCenterSlug ? { helpCenterSlug: workspace.helpCenterSlug } : null;
  },
});

/** Active custom domain of a help center: its shared address redirects there. */
export const getActiveDomain = query({
  args: { helpCenterSlug: v.string() },
  handler: async (ctx, args): Promise<{ hostname: string } | null> => {
    const slug = normalizeHelpCenterSlug(args.helpCenterSlug);
    if (!slug || slug.length > 100) {
      return null;
    }
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_help_center_slug", (q) => q.eq("helpCenterSlug", slug))
      .first();
    if (!workspace) {
      return null;
    }
    const row = await ctx.db
      .query("helpCenterCustomDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspace._id))
      .first();
    return row && row.cloudflareId && isCustomHostnameActive(row)
      ? { hostname: row.hostname }
      : null;
  },
});

// ---------------------------------------------------------------------------
// Internal

export const getDomainInternal = internalQuery({
  args: { id: v.id("helpCenterCustomDomains") },
  handler: async (ctx, args) => await ctx.db.get(args.id),
});

export const reserveDomain = internalMutation({
  args: { workspaceId: v.id("workspaces"), hostname: v.string(), actorId: v.id("users") },
  handler: async (ctx, args): Promise<Id<"helpCenterCustomDomains">> => {
    const current = await ctx.db
      .query("helpCenterCustomDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .first();
    if (current) {
      throw createError(
        "CONFLICT",
        current.hostname === args.hostname
          ? "This domain is already added."
          : "Your help center already has a custom domain. Remove it first."
      );
    }
    const owner = await ctx.db
      .query("helpCenterCustomDomains")
      .withIndex("by_hostname", (q) => q.eq("hostname", args.hostname))
      .first();
    if (owner) {
      throw createError(
        "ALREADY_EXISTS",
        "This domain is already used by another workspace. Contact support if it is yours."
      );
    }
    const now = Date.now();
    const id = await ctx.db.insert("helpCenterCustomDomains", {
      workspaceId: args.workspaceId,
      hostname: args.hostname,
      status: "initializing",
      sslStatus: "initializing",
      records: [],
      verificationErrors: [],
      createdAt: now,
      updatedAt: now,
    });
    await logAudit(ctx, {
      workspaceId: args.workspaceId,
      actorId: args.actorId,
      actorType: "user",
      action: "workspace.settings.changed",
      resourceType: "workspace",
      resourceId: args.workspaceId,
      metadata: { setting: "helpCenterCustomDomain", value: args.hostname },
    });
    return id;
  },
});

export const saveState = internalMutation({
  args: { id: v.id("helpCenterCustomDomains"), state: stateValidator },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || (row.cloudflareId && row.cloudflareId !== args.state.cloudflareId)) {
      return;
    }
    const now = Date.now();
    const active = isCustomHostnameActive(args.state);
    await ctx.db.patch(row._id, {
      cloudflareId: args.state.cloudflareId,
      status: args.state.status,
      sslStatus: args.state.sslStatus,
      records: args.state.records,
      verificationErrors: args.state.verificationErrors,
      lastCheckedAt: now,
      updatedAt: now,
      ...(active && !row.activatedAt ? { activatedAt: now } : {}),
    });
  },
});

export const deleteDomainRow = internalMutation({
  args: { id: v.id("helpCenterCustomDomains"), actorId: v.optional(v.id("users")) },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) {
      return;
    }
    await ctx.db.delete(row._id);
    if (args.actorId) {
      await logAudit(ctx, {
        workspaceId: row.workspaceId,
        actorId: args.actorId,
        actorType: "user",
        action: "workspace.settings.changed",
        resourceType: "workspace",
        resourceId: row.workspaceId,
        metadata: { setting: "helpCenterCustomDomain", value: null },
      });
    }
  },
});

/**
 * Automatic status check of a pending domain, rescheduled with a growing delay until the
 * domain is active or failed, or for 48 h after it was added. Stops if the domain was removed
 * or replaced in the meantime.
 */
export const pollDomain = internalAction({
  args: { id: v.id("helpCenterCustomDomains"), cloudflareId: v.string(), attempt: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const row = await getShallowRunQuery(ctx)(GET_DOMAIN_REF, { id: args.id });
    if (!row || row.cloudflareId !== args.cloudflareId) {
      return;
    }
    const config = getCloudflareConfig();
    if (!config) {
      return;
    }
    let state: CustomHostnameState | null = null;
    try {
      state = await getCustomHostname(config, args.cloudflareId);
    } catch (error) {
      if (error instanceof CloudflareError && error.status === 404) {
        return;
      }
      // Temporary failure: try again at the next step
      console.error("[helpCenterDomains] status check failed", error instanceof Error ? error.message : error);
    }
    if (state) {
      await getShallowRunMutation(ctx)(SAVE_STATE_REF, { id: row._id, state });
      if (customDomainState(state) !== "pending") {
        return;
      }
    }
    const delay = nextPollDelay(args.attempt + 1);
    if (Date.now() + delay > row.createdAt + POLL_WINDOW_MS) {
      return;
    }
    await getShallowRunAfter(ctx)(delay, POLL_DOMAIN_REF, {
      id: row._id,
      cloudflareId: args.cloudflareId,
      attempt: args.attempt + 1,
    });
  },
});

/** Deletes the Cloudflare custom hostname of a deleted workspace (dataDeletion.ts). */
export const deleteHostnameOfDeletedWorkspace = internalAction({
  args: { cloudflareId: v.string() },
  handler: async (_ctx, args): Promise<void> => {
    const config = getCloudflareConfig();
    if (!config) {
      console.error(`[helpCenterDomains] ${NOT_CONFIGURED_MESSAGE} Hostname ${args.cloudflareId} kept on Cloudflare.`);
      return;
    }
    await deleteCustomHostname(config, args.cloudflareId);
  },
});
