import { generateKeyPairSync } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { resolveWorkspaceOutcome } from "../convex/accountDeletion";

/**
 * Deletion of a member's own account from the apps (#36). The full "nothing left" check of a
 * workspace deleted with its only member is in dataDeletion.test.ts.
 */

const sentEmails: Array<{ to: string[]; html: string }> = [];
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (message: { to: string[]; html: string }) => {
        sentEmails.push(message);
        return { error: null };
      },
    };
  },
}));

const modules = import.meta.glob("../convex/**/*.ts");

type Role = "owner" | "admin" | "agent" | "viewer";

let t: ReturnType<typeof convexTest>;

beforeEach(() => {
  vi.useFakeTimers();
  sentEmails.length = 0;
  t = convexTest(schema, modules);
});

afterEach(() => {
  vi.useRealTimers();
});

function signIn(userId: Id<"users">) {
  return t.withIdentity({ subject: `${userId}|session`, tokenIdentifier: `test|${userId}` });
}

async function seedWorkspace(name: string) {
  return await t.run(async (ctx) => ctx.db.insert("workspaces", { name, createdAt: Date.now() }));
}

async function seedMember(workspaceId: Id<"workspaces">, email: string, role: Role) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", {
      email,
      name: email.split("@")[0],
      workspaceId,
      role: role === "agent" || role === "viewer" ? "agent" : "admin",
      createdAt: now,
      emailVerificationTime: now,
    });
    const membershipId = await ctx.db.insert("workspaceMembers", {
      userId,
      workspaceId,
      role,
      createdAt: now,
    });
    return { userId, membershipId };
  });
}

/** Sign-in method, session, push token and preferences, as a real account has. */
async function seedAccountData(userId: Id<"users">, workspaceId: Id<"workspaces">, email: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const accountId = await ctx.db.insert("authAccounts", {
      userId,
      provider: "resend-otp",
      providerAccountId: email,
    });
    await ctx.db.insert("authVerificationCodes", {
      accountId,
      provider: "resend-otp",
      code: "hashed",
      expirationTime: now + 60_000,
    });
    await ctx.db.insert("authRateLimits", {
      identifier: email,
      lastAttemptTime: now,
      attemptsLeft: 9,
    });
    const sessionId = await ctx.db.insert("authSessions", {
      userId,
      expirationTime: now + 60_000,
    });
    await ctx.db.insert("authRefreshTokens", { sessionId, expirationTime: now + 60_000 });
    await ctx.db.insert("pushTokens", {
      userId,
      token: `ExponentPushToken[${email}]`,
      platform: "ios",
      createdAt: now,
    });
    await ctx.db.insert("notificationPreferences", {
      userId,
      workspaceId,
      muted: false,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("recentContentAccess", {
      userId,
      workspaceId,
      contentType: "article",
      contentId: "x",
      accessedAt: now,
    });
  });
}

async function accountRows(userId: Id<"users">, email: string) {
  return await t.run(async (ctx) => ({
    user: await ctx.db.get(userId),
    memberships: await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    accounts: await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .collect(),
    codes: await ctx.db.query("authVerificationCodes").collect(),
    rateLimits: await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", email))
      .collect(),
    sessions: await ctx.db
      .query("authSessions")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .collect(),
    refreshTokens: await ctx.db.query("authRefreshTokens").collect(),
    pushTokens: await ctx.db
      .query("pushTokens")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    preferences: await ctx.db
      .query("notificationPreferences")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    recent: await ctx.db
      .query("recentContentAccess")
      .withIndex("by_user_workspace", (q) => q.eq("userId", userId))
      .collect(),
  }));
}

describe("resolveWorkspaceOutcome", () => {
  it("deletes a workspace the member is alone in, whatever the role", () => {
    expect(resolveWorkspaceOutcome({ role: "agent" }, [])).toBe("delete_workspace");
    expect(resolveWorkspaceOutcome({ role: "owner" }, [])).toBe("delete_workspace");
  });

  it("asks the owner to transfer ownership when others remain", () => {
    expect(resolveWorkspaceOutcome({ role: "owner" }, [{ role: "admin" }])).toBe(
      "transfer_ownership"
    );
  });

  it("asks the last admin of a workspace without owner to promote someone", () => {
    expect(resolveWorkspaceOutcome({ role: "admin" }, [{ role: "agent" }])).toBe("promote_admin");
    expect(resolveWorkspaceOutcome({ role: "admin" }, [{ role: "agent" }, { role: "admin" }])).toBe(
      "leave"
    );
    expect(resolveWorkspaceOutcome({ role: "admin" }, [{ role: "owner" }])).toBe("leave");
  });

  it("lets agents and viewers leave", () => {
    expect(resolveWorkspaceOutcome({ role: "agent" }, [{ role: "agent" }])).toBe("leave");
    expect(resolveWorkspaceOutcome({ role: "viewer" }, [{ role: "owner" }])).toBe("leave");
  });
});

describe("deleteMyAccount (#36)", () => {
  it("removes the member from a shared workspace and keeps the workspace and its content", async () => {
    const workspaceId = await seedWorkspace("Shared");
    const owner = await seedMember(workspaceId, "owner@example.com", "owner");
    const leaving = await seedMember(workspaceId, "leaving@example.com", "agent");
    await seedAccountData(leaving.userId, workspaceId, "leaving@example.com");
    await seedAccountData(owner.userId, workspaceId, "owner@example.com");
    const conversationId = await t.run(async (ctx) => {
      const now = Date.now();
      const id = await ctx.db.insert("conversations", {
        workspaceId,
        status: "open",
        createdAt: now,
        updatedAt: now,
        assignedAgentId: leaving.userId,
      });
      await ctx.db.insert("messages", {
        conversationId: id,
        workspaceId,
        senderId: leaving.userId,
        senderType: "agent",
        content: "Reply written by the leaving member",
        createdAt: now,
      });
      await ctx.db.insert("workspaceInvitations", {
        workspaceId,
        email: "leaving@example.com",
        role: "agent",
        invitedBy: owner.userId,
        status: "accepted",
        createdAt: now,
      });
      return id;
    });

    const member = signIn(leaving.userId);
    const plan = await member.query(api.accountDeletion.getDeletionPlan, {});
    expect(plan.canDelete).toBe(true);
    expect(plan.workspaces).toEqual([
      expect.objectContaining({ workspaceId, outcome: "leave", candidates: [] }),
    ]);

    await member.mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: "leaving@example.com",
      deleteWorkspaceIds: [],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const gone = await accountRows(leaving.userId, "leaving@example.com");
    expect(gone.user).toBeNull();
    expect(gone.memberships).toEqual([]);
    expect(gone.accounts).toEqual([]);
    expect(gone.rateLimits).toEqual([]);
    expect(gone.sessions).toEqual([]);
    expect(gone.pushTokens).toEqual([]);
    expect(gone.preferences).toEqual([]);
    expect(gone.recent).toEqual([]);

    // The other member keeps everything
    const kept = await accountRows(owner.userId, "owner@example.com");
    expect(kept.user).not.toBeNull();
    expect(kept.accounts).toHaveLength(1);
    expect(kept.codes).toHaveLength(1);
    expect(kept.refreshTokens).toHaveLength(1);
    expect(kept.sessions).toHaveLength(1);
    expect(kept.pushTokens).toHaveLength(1);

    // The workspace and what the member wrote in it stay, the invitation holding the address goes
    const workspace = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(workspaceId),
      conversation: await ctx.db.get(conversationId),
      messages: await ctx.db
        .query("messages")
        .withIndex("by_conversation", (q) => q.eq("conversationId", conversationId))
        .collect(),
      invitations: await ctx.db
        .query("workspaceInvitations")
        .withIndex("by_email", (q) => q.eq("email", "leaving@example.com"))
        .collect(),
      audit: await ctx.db
        .query("auditLogs")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect(),
    }));
    expect(workspace.workspace).not.toBeNull();
    expect(workspace.conversation).not.toBeNull();
    expect(workspace.messages).toHaveLength(1);
    expect(workspace.invitations).toEqual([]);
    expect(workspace.audit).toEqual([
      expect.objectContaining({
        action: "user.removed",
        metadata: expect.objectContaining({ reason: "account_deleted" }),
      }),
    ]);
  });

  it("refuses a transfer of ownership to oneself, which would leave no owner", async () => {
    const workspaceId = await seedWorkspace("Solo");
    const owner = await seedMember(workspaceId, "solo@example.com", "owner");
    const member = signIn(owner.userId);

    await expect(
      member.mutation(api.workspaceMembers.transferOwnership, {
        workspaceId,
        newOwnerId: owner.userId,
      })
    ).rejects.toThrow(/already own/);
    const membership = await t.run(async (ctx) => ctx.db.get(owner.membershipId));
    expect(membership?.role).toBe("owner");
  });

  it("refuses the owner of a shared workspace until ownership is transferred", async () => {
    const workspaceId = await seedWorkspace("Team");
    const owner = await seedMember(workspaceId, "boss@example.com", "owner");
    const colleague = await seedMember(workspaceId, "colleague@example.com", "agent");
    const member = signIn(owner.userId);

    const plan = await member.query(api.accountDeletion.getDeletionPlan, {});
    expect(plan.canDelete).toBe(false);
    expect(plan.workspaces[0]).toMatchObject({
      outcome: "transfer_ownership",
      candidates: [
        expect.objectContaining({ userId: colleague.userId, email: "colleague@example.com" }),
      ],
    });
    await expect(
      member.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: "boss@example.com",
        deleteWorkspaceIds: [],
      })
    ).rejects.toThrow(/Transfer ownership of Team/);

    await member.mutation(api.workspaceMembers.transferOwnership, {
      workspaceId,
      newOwnerId: colleague.userId,
    });
    const after = await member.query(api.accountDeletion.getDeletionPlan, {});
    expect(after.workspaces[0].outcome).toBe("leave");
    await member.mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: "boss@example.com",
      deleteWorkspaceIds: [],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const remaining = await t.run(async (ctx) =>
      ctx.db
        .query("workspaceMembers")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
        .collect()
    );
    expect(remaining).toEqual([
      expect.objectContaining({ userId: colleague.userId, role: "owner" }),
    ]);
  });

  it("refuses the last admin of a workspace without owner until another member is admin", async () => {
    const workspaceId = await seedWorkspace("Signed up");
    const admin = await seedMember(workspaceId, "admin@example.com", "admin");
    const agent = await seedMember(workspaceId, "agent@example.com", "agent");
    const member = signIn(admin.userId);

    await expect(
      member.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: "admin@example.com",
        deleteWorkspaceIds: [],
      })
    ).rejects.toThrow(/Make another member of Signed up an admin/);

    await member.mutation(api.workspaceMembers.updateRole, {
      membershipId: agent.membershipId,
      role: "admin",
    });
    await member.mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: "admin@example.com",
      deleteWorkspaceIds: [],
    });
    expect(await t.run(async (ctx) => ctx.db.get(admin.userId))).toBeNull();
    expect(await t.run(async (ctx) => ctx.db.get(workspaceId))).not.toBeNull();
  });

  it("refuses a wrong address, and a list of deleted workspaces that no longer matches", async () => {
    const alone = await seedWorkspace("Alone");
    const shared = await seedWorkspace("Shared");
    const user = await seedMember(alone, "me@example.com", "admin");
    await t.run(async (ctx) => {
      await ctx.db.insert("workspaceMembers", {
        userId: user.userId,
        workspaceId: shared,
        role: "agent",
        createdAt: Date.now(),
      });
    });
    const other = await seedMember(shared, "other@example.com", "owner");
    const member = signIn(user.userId);

    await expect(
      member.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: "someone@example.com",
        deleteWorkspaceIds: [alone],
      })
    ).rejects.toThrow(/does not match/);
    // The app showed only "Alone" as deleted; then "Shared" lost its other member
    await t.run(async (ctx) => {
      await ctx.db.delete(other.membershipId);
    });
    await expect(
      member.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: "me@example.com",
        deleteWorkspaceIds: [alone],
      })
    ).rejects.toThrow(/changed since/);
    expect(await t.run(async (ctx) => ctx.db.get(user.userId))).not.toBeNull();
    expect(await t.run(async (ctx) => ctx.db.get(shared))).not.toBeNull();
  });
});

describe("deleting an account in no workspace (#486)", () => {
  // An invited account before it accepts, or whose invitation was revoked: no active workspace,
  // no role, no membership
  async function seedInvitedAccount(email: string) {
    const workspaceId = await seedWorkspace("Inviting");
    const owner = await seedMember(workspaceId, "inviter@example.com", "owner");
    const userId = await t.run(async (ctx) => {
      const now = Date.now();
      const id = await ctx.db.insert("users", {
        email,
        name: "Invited",
        createdAt: now,
        emailVerificationTime: now,
      });
      await ctx.db.insert("workspaceInvitations", {
        workspaceId,
        email,
        role: "agent",
        invitedBy: owner.userId,
        status: "pending",
        createdAt: now,
      });
      return id;
    });
    await seedAccountData(userId, workspaceId, email);
    return { workspaceId, owner, userId };
  }

  it("reads an empty plan and deletes the account and everything it holds", async () => {
    const email = "invited@example.com";
    const { workspaceId, owner, userId } = await seedInvitedAccount(email);
    const member = signIn(userId);

    const plan = await member.query(api.accountDeletion.getDeletionPlan, {});
    expect(plan).toEqual({ email, workspaces: [], canDelete: true });

    await expect(
      member.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: "someone@example.com",
        deleteWorkspaceIds: [],
      })
    ).rejects.toThrow(/does not match/);
    // A workspace the account does not belong to cannot be slipped into the deletion
    await expect(
      member.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: email,
        deleteWorkspaceIds: [workspaceId],
      })
    ).rejects.toThrow(/changed since/);

    await member.mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: ` ${email.toUpperCase()} `,
      deleteWorkspaceIds: [],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const gone = await accountRows(userId, email);
    expect(gone.user).toBeNull();
    expect(gone.memberships).toEqual([]);
    expect(gone.accounts).toEqual([]);
    expect(gone.rateLimits).toEqual([]);
    expect(gone.sessions).toEqual([]);
    expect(gone.pushTokens).toEqual([]);
    expect(gone.preferences).toEqual([]);
    expect(gone.recent).toEqual([]);

    const after = await t.run(async (ctx) => ({
      invitations: await ctx.db
        .query("workspaceInvitations")
        .withIndex("by_email", (q) => q.eq("email", email))
        .collect(),
      workspace: await ctx.db.get(workspaceId),
      ownerMembership: await ctx.db.get(owner.membershipId),
    }));
    expect(after.invitations).toEqual([]);
    expect(after.workspace).not.toBeNull();
    expect(after.ownerMembership).not.toBeNull();

    await expect(member.query(api.accountDeletion.getDeletionPlan, {})).rejects.toThrow(
      /Authentication required/
    );
  });

  it("still refuses the account every function that needs a workspace", async () => {
    const { userId } = await seedInvitedAccount("waiting@example.com");
    await expect(signIn(userId).mutation(api.workspaces.getOrCreateDefault, {})).rejects.toThrow(
      /Not authenticated/
    );
    const memberships = await t.run(async (ctx) =>
      ctx.db
        .query("workspaceMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    );
    expect(memberships).toEqual([]);
  });

  it("refuses a caller who is not signed in", async () => {
    await expect(t.query(api.accountDeletion.getDeletionPlan, {})).rejects.toThrow(
      /Authentication required/
    );
    await expect(
      t.mutation(api.accountDeletion.deleteMyAccount, {
        confirmEmail: "anyone@example.com",
        deleteWorkspaceIds: [],
      })
    ).rejects.toThrow(/Authentication required/);
  });
});

describe("deleteAccountByEmail (operators)", () => {
  it("deletes the account and its own workspace, and leaves a shared one", async () => {
    const own = await seedWorkspace("Own");
    const shared = await seedWorkspace("Shared");
    const user = await seedMember(own, "seat@example.com", "admin");
    const admin = await seedMember(shared, "admin@example.com", "admin");
    const seat = await t.run(async (ctx) =>
      ctx.db.insert("workspaceMembers", {
        userId: user.userId,
        workspaceId: shared,
        role: "agent",
        createdAt: Date.now(),
      })
    );

    await expect(
      t.mutation(internal.accountDeletion.deleteAccountByEmail, {
        email: "nobody@example.com",
        deleteWorkspaceIds: [],
      })
    ).rejects.toThrow(/No account/);
    // The shared workspace is not the account's alone: refused
    await expect(
      t.mutation(internal.accountDeletion.deleteAccountByEmail, {
        email: "seat@example.com",
        deleteWorkspaceIds: [own, shared],
      })
    ).rejects.toThrow(/changed since/);

    await t.mutation(internal.accountDeletion.deleteAccountByEmail, {
      email: " Seat@Example.com ",
      deleteWorkspaceIds: [own],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const state = await t.run(async (ctx) => ({
      user: await ctx.db.get(user.userId),
      own: await ctx.db.get(own),
      shared: await ctx.db.get(shared),
      seat: await ctx.db.get(seat),
      admin: await ctx.db.get(admin.membershipId),
      jobs: await ctx.db.query("dataDeletionJobs").collect(),
    }));
    expect(state.user).toBeNull();
    expect(state.own).toBeNull();
    expect(state.seat).toBeNull();
    expect(state.shared).not.toBeNull();
    expect(state.admin).not.toBeNull();
    expect(state.jobs).toHaveLength(2);
    expect(state.jobs.every((job) => job.completedAt !== undefined)).toBe(true);
  });
});

describe("deleting an account signed up with an e-mail code (#36)", () => {
  const ENV_KEYS = ["JWT_PRIVATE_KEY", "JWKS", "CONVEX_SITE_URL", "SITE_URL"] as const;
  const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

  beforeAll(() => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    for (const key of ENV_KEYS) {
      previousEnv[key] = process.env[key];
    }
    process.env.JWT_PRIVATE_KEY = privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString()
      .trimEnd()
      .replace(/\n/g, " ");
    process.env.JWKS = JSON.stringify({
      keys: [{ use: "sig", alg: "RS256", ...publicKey.export({ format: "jwk" }) }],
    });
    process.env.CONVEX_SITE_URL = "https://test.convex.site";
    process.env.SITE_URL = "https://app.example.com";
  });

  afterAll(() => {
    for (const key of ENV_KEYS) {
      if (previousEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previousEnv[key];
      }
    }
  });

  async function signUp(email: string) {
    await t.action(api.auth.signIn, { provider: "resend-otp", params: { email } });
    const code = sentEmails.at(-1)!.html.match(/>(\d{6})</)![1];
    const result = (await t.action(api.auth.signIn, {
      provider: "resend-otp",
      params: { email, code },
    })) as { tokens?: { token: string } | null };
    expect(result.tokens?.token).toEqual(expect.any(String));
    return await t.run(async (ctx) => {
      const user = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      const session = await ctx.db
        .query("authSessions")
        .withIndex("userId", (q) => q.eq("userId", user!._id))
        .first();
      return { userId: user!._id, sessionId: session!._id, workspaceId: user!.workspaceId! };
    });
  }

  it("leaves no sign-in data, and the address can sign up again from scratch", async () => {
    const email = "fresh@example.com";
    const first = await signUp(email);
    const member = t.withIdentity({ subject: `${first.userId}|${first.sessionId}` });

    await member.mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: email,
      deleteWorkspaceIds: [first.workspaceId],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const leftovers = await t.run(async (ctx) => ({
      users: await ctx.db.query("users").collect(),
      accounts: await ctx.db.query("authAccounts").collect(),
      sessions: await ctx.db.query("authSessions").collect(),
      refreshTokens: await ctx.db.query("authRefreshTokens").collect(),
      codes: await ctx.db.query("authVerificationCodes").collect(),
      workspaces: await ctx.db.query("workspaces").collect(),
      members: await ctx.db.query("workspaceMembers").collect(),
    }));
    expect(leftovers).toEqual({
      users: [],
      accounts: [],
      sessions: [],
      refreshTokens: [],
      codes: [],
      workspaces: [],
      members: [],
    });
    await expect(member.query(api.accountDeletion.getDeletionPlan, {})).rejects.toThrow(
      /Authentication required/
    );

    const second = await signUp(email);
    expect(second.userId).not.toBe(first.userId);
    expect(second.workspaceId).not.toBe(first.workspaceId);
  });
});

describe("deleting an account that signs in with Apple (#442)", () => {
  const APPLE_ENV = { AUTH_APPLE_ID: "com.answel.signin", AUTH_APPLE_SECRET: "client-secret-jwt" };
  const previous: Record<string, string | undefined> = {};
  let calls: Array<{ url: string; body: URLSearchParams }>;
  let statuses: number[];

  beforeEach(() => {
    for (const [key, value] of Object.entries(APPLE_ENV)) {
      previous[key] = process.env[key];
      process.env[key] = value;
    }
    calls = [];
    statuses = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      calls.push({ url, body: new URLSearchParams(init.body) });
      return new Response(null, { status: statuses.shift() ?? 200 });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const key of Object.keys(APPLE_ENV)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  async function seedAppleAccount(email: string) {
    const workspaceId = await seedWorkspace(`${email} workspace`);
    const { userId } = await seedMember(workspaceId, email, "admin");
    await t.run(async (ctx) => {
      await ctx.db.insert("authAccounts", { userId, provider: "apple", providerAccountId: email });
      await ctx.db.insert("appleSignInTokens", {
        userId,
        refreshToken: `rt-${email}`,
        updatedAt: Date.now(),
      });
    });
    return { workspaceId, userId };
  }

  async function storedTokens() {
    return await t.run(async (ctx) => ctx.db.query("appleSignInTokens").collect());
  }

  it("revokes the refresh token at Apple and deletes it", async () => {
    const email = "apple-user@example.com";
    const { workspaceId, userId } = await seedAppleAccount(email);

    await signIn(userId).mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: email,
      deleteWorkspaceIds: [workspaceId],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://appleid.apple.com/auth/revoke");
    expect(Object.fromEntries(calls[0].body)).toEqual({
      client_id: "com.answel.signin",
      client_secret: "client-secret-jwt",
      token: `rt-${email}`,
      token_type_hint: "refresh_token",
    });
    expect(await storedTokens()).toEqual([]);
  });

  it("retries while Apple is unavailable, and not when Apple refuses the request", async () => {
    statuses = [503, 200];
    const first = await seedAppleAccount("retry@example.com");
    await t.mutation(internal.accountDeletion.deleteAccountByEmail, {
      email: "retry@example.com",
      deleteWorkspaceIds: [first.workspaceId],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(calls.map((call) => call.body.get("token"))).toEqual([
      "rt-retry@example.com",
      "rt-retry@example.com",
    ]);

    calls = [];
    statuses = [400];
    const second = await seedAppleAccount("refused@example.com");
    await t.mutation(internal.accountDeletion.deleteAccountByEmail, {
      email: "refused@example.com",
      deleteWorkspaceIds: [second.workspaceId],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(calls).toHaveLength(1);
    expect(await storedTokens()).toEqual([]);
  });

  it("calls nothing for an account without a stored Apple token", async () => {
    const workspaceId = await seedWorkspace("No Apple");
    const { userId } = await seedMember(workspaceId, "plain@example.com", "admin");
    await signIn(userId).mutation(api.accountDeletion.deleteMyAccount, {
      confirmEmail: "plain@example.com",
      deleteWorkspaceIds: [workspaceId],
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(calls).toEqual([]);
  });
});
