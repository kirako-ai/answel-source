import { expect } from "vitest";
import { convexTest } from "convex-test";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import schema from "../../convex/schema";
import { startWorkspaceTrial } from "../../convex/billing/access";
import { matchRoute } from "../../convex/publicApi/routes";
import { responseSchema } from "../../convex/publicApi/schemas";

/** Helpers of the public API tests (#33): a workspace, its members and keys, and requests. */

const modules = import.meta.glob("../../convex/**/*.ts");

export type TestConvex = ReturnType<typeof convexTest>;

export function newTestConvex(): TestConvex {
  return convexTest(schema, modules);
}

export type Role = "owner" | "admin" | "agent" | "viewer";

export type Member = {
  userId: Id<"users">;
  sessionId: Id<"authSessions">;
  workspaceId: Id<"workspaces">;
};

export async function addMember(
  t: TestConvex,
  workspaceId: Id<"workspaces">,
  role: Role,
  name = `Member ${role}`
): Promise<Member> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email: `${role}-${Math.random().toString(36).slice(2, 8)}@example.test`,
      name,
      workspaceId,
      role: role === "agent" || role === "viewer" ? "agent" : "admin",
      createdAt: now,
    });
    await ctx.db.insert("workspaceMembers", { userId, workspaceId, role, createdAt: now });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 365 * 24 * 3_600_000,
    });
    return { userId, sessionId, workspaceId };
  });
}

export type Workspace = {
  workspaceId: Id<"workspaces">;
  owner: Member;
  admin: Member;
  readKey: string;
  writeKey: string;
  writeKeyId: Id<"apiKeys">;
};

/** A workspace in trial, with an owner, an admin who created a read key and a read_write key. */
export async function seedWorkspace(t: TestConvex, name = "Acme"): Promise<Workspace> {
  const workspaceId = await t.run(async (ctx) => {
    const now = Date.now();
    const id = await ctx.db.insert("workspaces", { name, createdAt: now });
    await startWorkspaceTrial(ctx, id, now);
    return id;
  });
  const owner = await addMember(t, workspaceId, "owner", `${name} Owner`);
  const admin = await addMember(t, workspaceId, "admin", `${name} Admin`);
  const as = t.withIdentity({ subject: `${admin.userId}|${admin.sessionId}` });
  const read = await as.action(api.apiKeys.create, { workspaceId, name: "Reader", scope: "read" });
  const write = await as.action(api.apiKeys.create, {
    workspaceId,
    name: "Support agent",
    scope: "read_write",
  });
  return {
    workspaceId,
    owner,
    admin,
    readKey: read.key,
    writeKey: write.key,
    writeKeyId: write.keyId,
  };
}

export type ApiResult = {
  status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  headers: Headers;
};

/**
 * Sends a request to the public API. A success is checked against the route's response schema,
 * so the serializers and the OpenAPI description stay in agreement.
 */
export async function call(
  t: TestConvex,
  key: string | null,
  method: string,
  path: string,
  options: { body?: unknown; rawBody?: string; headers?: Record<string, string> } = {}
): Promise<ApiResult> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  let body: string | undefined = options.rawBody;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const response = await t.fetch(path, { method, headers, body });
  const text = await response.text();
  const result: ApiResult = {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    headers: response.headers,
  };
  if (response.status < 300) {
    const match = matchRoute(method, new URL(path, "https://api.test").pathname);
    if (match.kind === "found") {
      const schemaForRoute = responseSchema(match.route.response);
      const parsed = schemaForRoute?.safeParse(result.body);
      expect(parsed?.success, `${method} ${path}: ${JSON.stringify(parsed?.error?.issues)}`).toBe(
        true
      );
    }
  }
  return result;
}

/** Ends the trial: billing enforced and the workspace read-only. Returns a restore function. */
export async function makeReadOnly(t: TestConvex, workspaceId: Id<"workspaces">) {
  const previous = process.env.STRIPE_SECRET_KEY;
  // Billing enforced with a dummy value: nothing reaches Stripe
  process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
  await t.run(async (ctx) => {
    const subscription = await ctx.db
      .query("workspaceSubscriptions")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
      .unique();
    const now = Date.now();
    await ctx.db.patch(subscription!._id, {
      status: "trial_expired",
      trialEndsAt: now - 1000,
      readOnlySince: now - 1000,
    });
  });
  return () => {
    if (previous === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = previous;
    }
  };
}

export async function insertContact(
  t: TestConvex,
  workspaceId: Id<"workspaces">,
  fields: { name?: string; email?: string; externalUserId?: string; trustedEmail?: boolean } = {}
): Promise<Id<"visitors">> {
  // By default an address typed in a widget (not trusted, #269). `trustedEmail`: set by the API.
  const { trustedEmail, ...visitorFields } = fields;
  return await t.run(async (ctx) =>
    ctx.db.insert("visitors", {
      sessionId: `session-${Math.random()}`,
      workspaceId,
      createdAt: Date.now(),
      ...visitorFields,
      ...(trustedEmail && fields.email
        ? { emailProvenance: { email: fields.email, source: "api" as const } }
        : {}),
    })
  );
}

export async function insertConversation(
  t: TestConvex,
  workspaceId: Id<"workspaces">,
  visitorId: Id<"visitors">,
  fields: Partial<{
    status: "open" | "closed" | "snoozed";
    channel: "chat" | "email";
    assignedAgentId: Id<"users">;
  }> = {}
): Promise<Id<"conversations">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const conversationId = await ctx.db.insert("conversations", {
      workspaceId,
      visitorId,
      status: "open",
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now,
      aiWorkflowState: "none",
      ...fields,
    });
    await ctx.db.insert("messages", {
      conversationId,
      workspaceId,
      senderId: visitorId,
      senderType: "visitor",
      content: "Hello, my invoice is wrong",
      createdAt: now,
    });
    return conversationId;
  });
}
