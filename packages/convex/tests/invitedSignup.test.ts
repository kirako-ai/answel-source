import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

// #380: an invited person signs up without getting a workspace of their own, sees which
// workspace invites them from the link only, and lands in that workspace once they accept.

const sentEmails: Array<{ to: string | string[]; html: string }> = [];
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (message: { to: string | string[]; html: string }) => {
        sentEmails.push(message);
        return { error: null };
      },
    };
  },
}));

const modules = import.meta.glob("../convex/**/*.ts");

const ENV_KEYS = [
  "JWT_PRIVATE_KEY",
  "JWKS",
  "CONVEX_SITE_URL",
  "SITE_URL",
  "RESEND_API_KEY",
] as const;
const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

function recipients(message: { to: string | string[] }): string[] {
  return Array.isArray(message.to) ? message.to : [message.to];
}

function lastEmailTo(email: string) {
  const message = [...sentEmails].reverse().find((m) => recipients(m).includes(email));
  if (!message) {
    throw new Error(`No e-mail sent to ${email}`);
  }
  return message;
}

function lastCodeSentTo(email: string): string {
  const match = lastEmailTo(email).html.match(/>(\d{6})</);
  if (!match) {
    throw new Error("No 6-digit code in the verification e-mail");
  }
  return match[1];
}

function invitationTokenSentTo(email: string): string {
  const match = lastEmailTo(email).html.match(/\/invite\/accept\?invitation=([A-Za-z0-9_-]+)"/);
  if (!match) {
    throw new Error("No invitation link in the e-mail");
  }
  return match[1];
}

describe("invited sign-up (#380)", () => {
  let t: ReturnType<typeof convexTest>;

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
    process.env.RESEND_API_KEY = "re_test";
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

  beforeEach(() => {
    sentEmails.length = 0;
    t = convexTest(schema, modules);
  });

  async function requestCode(email: string) {
    await t.action(api.auth.signIn, { provider: "resend-otp", params: { email } });
  }

  async function enterCode(email: string) {
    await t.action(api.auth.signIn, {
      provider: "resend-otp",
      params: { email, code: lastCodeSentTo(email) },
    });
  }

  async function completeOAuth(
    provider: "google" | "github" | "apple",
    providerAccountId: string,
    profile: { email?: string; name?: string; emailVerified: boolean }
  ) {
    const signature = `sig-${providerAccountId}`;
    await t.run(async (ctx) => {
      await ctx.db.insert("authVerifiers", { signature });
    });
    return await t.mutation(internal.auth.store, {
      args: { type: "userOAuth", provider, providerAccountId, profile, signature },
    });
  }

  async function findUser(email: string) {
    return await t.run(async (ctx) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first()
    );
  }

  async function signedInAs(userId: Id<"users">) {
    const sessionId = await t.run(async (ctx) =>
      ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 60_000 })
    );
    return t.withIdentity({ subject: `${userId}|${sessionId}` });
  }

  async function membershipsOf(userId: Id<"users">) {
    return await t.run(async (ctx) =>
      ctx.db
        .query("workspaceMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    );
  }

  async function workspaceCount() {
    return await t.run(async (ctx) => (await ctx.db.query("workspaces").collect()).length);
  }

  async function subscriptionCount() {
    return await t.run(
      async (ctx) => (await ctx.db.query("workspaceSubscriptions").collect()).length
    );
  }

  // An owner invites the address through the real action, so the e-mail carries the link.
  async function inviteThroughApp(invitedEmail: string, role: "admin" | "agent" = "agent") {
    const { workspaceId, ownerId } = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Acme Support", createdAt: now });
      const ownerId = await ctx.db.insert("users", {
        email: "owner@example.com",
        name: "Grace",
        workspaceId,
        role: "admin",
        createdAt: now,
        emailVerificationTime: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId: ownerId,
        workspaceId,
        role: "owner",
        createdAt: now,
      });
      return { workspaceId, ownerId };
    });
    const asOwner = await signedInAs(ownerId);
    const result = await asOwner.action(api.workspaceMembers.inviteToWorkspace, {
      workspaceId,
      email: invitedEmail,
      role,
      baseUrl: "https://app.example.com",
    });
    expect(result.status).toBe("invited");
    const invitation = await t.run(async (ctx) =>
      ctx.db
        .query("workspaceInvitations")
        .withIndex("by_email_workspace", (q) =>
          q.eq("email", invitedEmail).eq("workspaceId", workspaceId)
        )
        .first()
    );
    return {
      workspaceId,
      invitationId: invitation!._id,
      token: invitationTokenSentTo(invitedEmail),
    };
  }

  it("the link shows the inviting workspace only to whoever holds its secret", async () => {
    const email = "joiner@example.com";
    const { token } = await inviteThroughApp(email);

    // The token is not stored: only its hash
    const stored = await t.run(async (ctx) => ctx.db.query("workspaceInvitations").first());
    expect(stored!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(token);

    expect(await t.query(api.workspaceMembers.getInvitationPreview, { token })).toEqual({
      email,
      workspaceName: "Acme Support",
      inviterName: "Grace",
      role: "agent",
    });
    const forged = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
    expect(await t.query(api.workspaceMembers.getInvitationPreview, { token: forged })).toBeNull();
    expect(
      await t.query(api.workspaceMembers.getInvitationPreview, { token: "not-a-token" })
    ).toBeNull();
  });

  it("an e-mail code sign-up joins the inviting workspace without creating one", async () => {
    const email = "joiner@example.com";
    const { workspaceId, invitationId, token } = await inviteThroughApp(email, "admin");
    const workspacesBefore = await workspaceCount();
    const subscriptionsBefore = await subscriptionCount();

    await requestCode(email);
    await enterCode(email);

    const user = await findUser(email);
    expect(user!.workspaceId).toBeUndefined();
    expect(await membershipsOf(user!._id)).toEqual([]);
    expect(await workspaceCount()).toBe(workspacesBefore);
    expect(await subscriptionCount()).toBe(subscriptionsBefore);

    const asUser = await signedInAs(user!._id);
    // The sign-up page saves the name; no workspace to rename
    await asUser.mutation(api.auth.completeSignupProfile, {
      name: "Ada",
      workspaceName: "Ignored",
    });
    const current = await asUser.query(api.auth.currentUser, {});
    expect(current?.user.name).toBe("Ada");
    expect(current?.workspaces).toEqual([]);

    const pending = await asUser.query(api.workspaceMembers.getPendingInvitations, {});
    expect(pending).toEqual([
      expect.objectContaining({ _id: invitationId, workspaceId, workspaceName: "Acme Support" }),
    ]);
    await asUser.mutation(api.workspaceMembers.acceptInvitation, { invitationId });

    const memberships = await membershipsOf(user!._id);
    expect(memberships.map((m) => [m.workspaceId, m.role])).toEqual([[workspaceId, "admin"]]);
    const joined = await findUser(email);
    expect(joined!.workspaceId).toBe(workspaceId);
    expect(joined!.role).toBe("admin");
    const after = await asUser.query(api.auth.currentUser, {});
    expect(after?.workspaces.map((w) => w._id)).toEqual([workspaceId]);
    // A used invitation no longer previews
    expect(await t.query(api.workspaceMembers.getInvitationPreview, { token })).toBeNull();
  });

  it("an OAuth sign-up with a verified address joins without creating a workspace", async () => {
    const email = "oauth-joiner@example.com";
    const { workspaceId, invitationId } = await inviteThroughApp(email);
    const workspacesBefore = await workspaceCount();

    await completeOAuth("google", "google-joiner", { email, name: "Ada", emailVerified: true });

    const user = await findUser(email);
    expect(await membershipsOf(user!._id)).toEqual([]);
    expect(await workspaceCount()).toBe(workspacesBefore);

    const asUser = await signedInAs(user!._id);
    await asUser.mutation(api.workspaceMembers.acceptInvitation, { invitationId });
    const memberships = await membershipsOf(user!._id);
    expect(memberships.map((m) => [m.workspaceId, m.role])).toEqual([[workspaceId, "agent"]]);
    expect((await findUser(email))!.role).toBe("agent");
  });

  it("an unverified address still cannot see or accept the invitation", async () => {
    const email = "pending-code@example.com";
    const { invitationId } = await inviteThroughApp(email);

    await requestCode(email);
    const user = await findUser(email);
    const asUser = await signedInAs(user!._id);

    expect(await asUser.query(api.workspaceMembers.getPendingInvitations, {})).toEqual([]);
    await expect(
      asUser.mutation(api.workspaceMembers.acceptInvitation, { invitationId })
    ).rejects.toThrow(/Verify your email address/);
    await expect(asUser.mutation(api.auth.createFirstWorkspace, {})).rejects.toThrow(
      /Verify your email address/
    );
    expect(await membershipsOf(user!._id)).toEqual([]);
  });

  it("someone else's account cannot accept the invitation", async () => {
    const { invitationId } = await inviteThroughApp("joiner@example.com");
    await completeOAuth("github", "github-other", {
      email: "other@example.com",
      emailVerified: true,
    });
    const other = await findUser("other@example.com");
    const asOther = await signedInAs(other!._id);

    await expect(
      asOther.mutation(api.workspaceMembers.acceptInvitation, { invitationId })
    ).rejects.toThrow(/not for you/);
  });

  it("a sign-up without invitation still gets its own workspace and trial", async () => {
    await completeOAuth("google", "google-solo", {
      email: "solo@example.com",
      name: "Solo",
      emailVerified: true,
    });
    const user = await findUser("solo@example.com");
    const memberships = await membershipsOf(user!._id);
    expect(memberships).toHaveLength(1);
    expect(user!.workspaceId).toBe(memberships[0].workspaceId);
    const workspace = await t.run(async (ctx) => ctx.db.get(memberships[0].workspaceId));
    expect(workspace!.name).toBe("Solo's Workspace");
    expect(await subscriptionCount()).toBe(1);
  });

  it("an account left without workspace (invitation revoked) creates its own, once", async () => {
    const email = "revoked@example.com";
    const { invitationId } = await inviteThroughApp(email);
    await completeOAuth("apple", "apple-revoked", { email, emailVerified: true });
    await t.run(async (ctx) => ctx.db.patch(invitationId, { status: "declined" }));

    const user = await findUser(email);
    const asUser = await signedInAs(user!._id);
    expect(await asUser.query(api.workspaceMembers.getPendingInvitations, {})).toEqual([]);

    const { workspaceId } = await asUser.mutation(api.auth.createFirstWorkspace, {
      name: "My team",
    });
    const memberships = await membershipsOf(user!._id);
    expect(memberships.map((m) => [m.workspaceId, m.role])).toEqual([[workspaceId, "owner"]]);
    expect((await findUser(email))!.workspaceId).toBe(workspaceId);

    await expect(asUser.mutation(api.auth.createFirstWorkspace, {})).rejects.toThrow(
      /already belong/
    );
  });
});
