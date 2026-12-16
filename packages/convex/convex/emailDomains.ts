// Customer sending domains and campaign sender (#25). Domains are SES identities (Easy DKIM)
// associated with the workspace's SES tenant, see lib/ses.ts.

import { v } from "convex/values";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { authAction, authMutation, authQuery } from "./lib/authWrappers";
import { emailDomain, isValidEmail, normalizeDomain } from "./lib/emailDelivery";
import {
  SesError,
  createSesDomain,
  deleteSesDomain,
  getSesConfig,
  getSesDomain,
  type SesConfig,
} from "./lib/ses";
import { getEmailUsage } from "./billing/emailUsage";
import { getShallowRunMutation, getShallowRunQuery } from "./notifications/functionRefs";
import { createError } from "./utils/errors";

const PERMISSION = "settings.integrations" as const;
const MAX_DOMAINS_PER_WORKSPACE = 5;

const domainStatusValidator = v.union(
  v.literal("not_started"),
  v.literal("pending"),
  v.literal("verified"),
  v.literal("failed"),
  v.literal("temporary_failure")
);

const recordValidator = v.object({
  record: v.string(),
  type: v.string(),
  name: v.string(),
  value: v.string(),
  ttl: v.optional(v.string()),
  priority: v.optional(v.number()),
  status: v.string(),
});

type DomainStatus = Doc<"emailSendingDomains">["status"];
type DomainRecord = Doc<"emailSendingDomains">["records"][number];

function requireSes(): SesConfig {
  const config = getSesConfig();
  if (!config) {
    throw createError(
      "CONFLICT",
      "Sending domains are not configured on this deployment (SES variables)."
    );
  }
  return config;
}

function sesFailure(error: unknown, fallback: string): never {
  console.error(fallback, error);
  throw createError(
    "CONFLICT",
    error instanceof SesError && error.status < 500 ? error.message : fallback
  );
}

// ---------------------------------------------------------------------------
// Refs

type InternalQueryRef<Args extends Record<string, unknown>, Return> = FunctionReference<
  "query",
  "internal",
  Args,
  Return
>;
type InternalMutationRef<Args extends Record<string, unknown>, Return = unknown> =
  FunctionReference<"mutation", "internal", Args, Return>;

type DomainOwnerArgs = { domain: string };
type DomainOwnerResult = { workspaceId: Id<"workspaces"> } | null;

const GET_DOMAIN_OWNER_REF = makeFunctionReference<"query", DomainOwnerArgs, DomainOwnerResult>(
  "emailDomains:getDomainOwner"
) as unknown as InternalQueryRef<DomainOwnerArgs, DomainOwnerResult>;

type CountArgs = { workspaceId: Id<"workspaces"> };

const COUNT_DOMAINS_REF = makeFunctionReference<"query", CountArgs, number>(
  "emailDomains:countDomains"
) as unknown as InternalQueryRef<CountArgs, number>;

type GetDomainArgs = { id: Id<"emailSendingDomains"> };

const GET_DOMAIN_REF = makeFunctionReference<
  "query",
  GetDomainArgs,
  Doc<"emailSendingDomains"> | null
>("emailDomains:getDomainInternal") as unknown as InternalQueryRef<
  GetDomainArgs,
  Doc<"emailSendingDomains"> | null
>;

type SaveDomainArgs = {
  workspaceId: Id<"workspaces">;
  domain: string;
  status: DomainStatus;
  records: DomainRecord[];
};

const SAVE_DOMAIN_REF = makeFunctionReference<
  "mutation",
  SaveDomainArgs,
  Id<"emailSendingDomains">
>("emailDomains:saveDomain") as unknown as InternalMutationRef<
  SaveDomainArgs,
  Id<"emailSendingDomains">
>;

type UpdateDomainArgs = {
  id: Id<"emailSendingDomains">;
  status: DomainStatus;
  records: DomainRecord[];
};

const UPDATE_DOMAIN_REF = makeFunctionReference<"mutation", UpdateDomainArgs, unknown>(
  "emailDomains:updateDomainStatus"
) as unknown as InternalMutationRef<UpdateDomainArgs>;

const DELETE_DOMAIN_REF = makeFunctionReference<"mutation", GetDomainArgs, unknown>(
  "emailDomains:deleteDomainRow"
) as unknown as InternalMutationRef<GetDomainArgs>;

// ---------------------------------------------------------------------------
// Settings

export const getSettings = authQuery({
  args: { workspaceId: v.id("workspaces") },
  permission: PERMISSION,
  handler: async (ctx, args) => {
    const domains = await ctx.db
      .query("emailSendingDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    const sender = await ctx.db
      .query("emailSenders")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    const senderDomain = sender ? emailDomain(sender.fromEmail) : null;
    const allowance = await getEmailUsage(ctx, args.workspaceId);
    return {
      domains: domains.map((domain) => ({
        _id: domain._id,
        domain: domain.domain,
        status: domain.status,
        records: domain.records,
        lastCheckedAt: domain.lastCheckedAt ?? null,
      })),
      sender: sender
        ? {
            fromName: sender.fromName,
            fromEmail: sender.fromEmail,
            verified: domains.some(
              (domain) => domain.domain === senderDomain && domain.status === "verified"
            ),
          }
        : null,
      allowance,
    };
  },
});

export const setSender = authMutation({
  args: {
    workspaceId: v.id("workspaces"),
    fromName: v.string(),
    fromEmail: v.string(),
  },
  permission: PERMISSION,
  handler: async (ctx, args) => {
    const fromName = args.fromName.trim();
    const fromEmail = args.fromEmail.trim().toLowerCase();
    if (!fromName || fromName.length > 100) {
      throw createError("INVALID_INPUT", "Enter a sender name of 100 characters at most.");
    }
    const domain = emailDomain(fromEmail);
    if (!isValidEmail(fromEmail) || !domain) {
      throw createError("INVALID_INPUT", "Enter a valid sender address.");
    }
    const domains = await ctx.db
      .query("emailSendingDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    if (!domains.some((entry) => entry.domain === domain && entry.status === "verified")) {
      throw createError(
        "CONFLICT",
        `The sender address must be on a verified domain of this workspace. Add and verify ${domain} first.`
      );
    }

    const existing = await ctx.db
      .query("emailSenders")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, { fromName, fromEmail, updatedAt: now });
      return existing._id;
    }
    return await ctx.db.insert("emailSenders", {
      workspaceId: args.workspaceId,
      fromName,
      fromEmail,
      updatedAt: now,
    });
  },
});

export const addDomain = authAction({
  args: { workspaceId: v.id("workspaces"), domain: v.string() },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<Id<"emailSendingDomains">> => {
    const domain = normalizeDomain(args.domain);
    if (!domain) {
      throw createError("INVALID_INPUT", "Enter a domain such as example.com or mail.example.com.");
    }
    if (domain === "answel.com" || domain.endsWith(".answel.com")) {
      throw createError("INVALID_INPUT", "Use your own domain.");
    }
    const runQuery = getShallowRunQuery(ctx);
    const owner = await runQuery(GET_DOMAIN_OWNER_REF, { domain });
    if (owner) {
      throw createError(
        "CONFLICT",
        owner.workspaceId === args.workspaceId
          ? "This domain is already added."
          : "This domain is already used by another workspace. Contact support if it is yours."
      );
    }
    if ((await runQuery(COUNT_DOMAINS_REF, { workspaceId: args.workspaceId })) >= MAX_DOMAINS_PER_WORKSPACE) {
      throw createError("CONFLICT", `A workspace can have ${MAX_DOMAINS_PER_WORKSPACE} domains at most.`);
    }

    const config = requireSes();
    let state;
    try {
      state = await createSesDomain(config, String(args.workspaceId), domain);
    } catch (error) {
      sesFailure(error, "The e-mail service refused this domain.");
    }

    return await getShallowRunMutation(ctx)(SAVE_DOMAIN_REF, {
      workspaceId: args.workspaceId,
      domain,
      status: state.status,
      records: state.records,
    });
  },
});

export const verifyDomain = authAction({
  args: { workspaceId: v.id("workspaces"), domainId: v.id("emailSendingDomains") },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<DomainStatus> => {
    const row = await getShallowRunQuery(ctx)(GET_DOMAIN_REF, { id: args.domainId });
    if (!row || row.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Domain not found");
    }
    // SES checks the DNS records by itself: this reads where it stands
    let state;
    try {
      state = await getSesDomain(requireSes(), row.domain);
    } catch (error) {
      sesFailure(error, "Could not read the domain status.");
    }
    await getShallowRunMutation(ctx)(UPDATE_DOMAIN_REF, {
      id: row._id,
      status: state.status,
      records: state.records,
    });
    return state.status;
  },
});

export const removeDomain = authAction({
  args: { workspaceId: v.id("workspaces"), domainId: v.id("emailSendingDomains") },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<void> => {
    const row = await getShallowRunQuery(ctx)(GET_DOMAIN_REF, { id: args.domainId });
    if (!row || row.workspaceId !== args.workspaceId) {
      throw createError("NOT_FOUND", "Domain not found");
    }
    try {
      await deleteSesDomain(requireSes(), String(args.workspaceId), row.domain);
    } catch (error) {
      sesFailure(error, "Could not remove the domain.");
    }
    await getShallowRunMutation(ctx)(DELETE_DOMAIN_REF, { id: args.domainId });
  },
});

/**
 * Removal of a domain by the operators (test domains), from the Convex CLI: same steps as
 * `removeDomain`, without a signed-in member.
 */
export const removeDomainInternal = internalAction({
  args: { domainId: v.id("emailSendingDomains") },
  handler: async (ctx, args): Promise<void> => {
    const row = await getShallowRunQuery(ctx)(GET_DOMAIN_REF, { id: args.domainId });
    if (!row) {
      throw createError("NOT_FOUND", "Domain not found");
    }
    await deleteSesDomain(requireSes(), String(row.workspaceId), row.domain);
    await getShallowRunMutation(ctx)(DELETE_DOMAIN_REF, { id: args.domainId });
  },
});

// ---------------------------------------------------------------------------
// Internal

export const getDomainOwner = internalQuery({
  args: { domain: v.string() },
  handler: async (ctx, args): Promise<DomainOwnerResult> => {
    const row = await ctx.db
      .query("emailSendingDomains")
      .withIndex("by_domain", (q) => q.eq("domain", args.domain))
      .first();
    return row ? { workspaceId: row.workspaceId } : null;
  },
});

export const countDomains = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<number> => {
    const rows = await ctx.db
      .query("emailSendingDomains")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    return rows.length;
  },
});

export const getDomainInternal = internalQuery({
  args: { id: v.id("emailSendingDomains") },
  handler: async (ctx, args) => await ctx.db.get(args.id),
});

export const saveDomain = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    domain: v.string(),
    status: domainStatusValidator,
    records: v.array(recordValidator),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("emailSendingDomains", {
      ...args,
      lastCheckedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateDomainStatus = internalMutation({
  args: {
    id: v.id("emailSendingDomains"),
    status: domainStatusValidator,
    records: v.array(recordValidator),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) {
      return;
    }
    const now = Date.now();
    await ctx.db.patch(row._id, {
      status: args.status,
      ...(args.records.length > 0 ? { records: args.records } : {}),
      lastCheckedAt: now,
      updatedAt: now,
    });
  },
});

export const deleteDomainRow = internalMutation({
  args: { id: v.id("emailSendingDomains") },
  handler: async (ctx, args) => {
    if (await ctx.db.get(args.id)) {
      await ctx.db.delete(args.id);
    }
  },
});
