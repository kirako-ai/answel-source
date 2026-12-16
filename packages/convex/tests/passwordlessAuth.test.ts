import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  appleProfile,
  googleProfile,
  pickVerifiedGitHubEmail,
  resolveAuthRedirect,
} from "../convex/authConvex";

// Capture the verification e-mails instead of calling Resend.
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

const ENV_KEYS = ["JWT_PRIVATE_KEY", "JWKS", "CONVEX_SITE_URL", "SITE_URL"] as const;
const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

function lastCodeSentTo(email: string): string {
  const message = [...sentEmails].reverse().find((m) => m.to.includes(email));
  if (!message) {
    throw new Error(`No verification e-mail sent to ${email}`);
  }
  const match = message.html.match(/>(\d{6})</);
  if (!match) {
    throw new Error("No 6-digit code in the verification e-mail");
  }
  return match[1];
}

type SignInResult = { tokens?: { token: string; refreshToken: string } | null; started?: boolean };

describe("passwordless sign-up and sign-in", () => {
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
    return (await t.action(api.auth.signIn, {
      provider: "resend-otp",
      params: { email },
    })) as SignInResult;
  }

  async function enterCode(email: string, code: string) {
    return (await t.action(api.auth.signIn, {
      provider: "resend-otp",
      params: { email, code },
    })) as SignInResult;
  }

  // Runs the step Convex Auth performs once Google, GitHub or Apple has returned a profile.
  async function completeOAuth(
    provider: "google" | "github" | "apple",
    providerAccountId: string,
    profile: { email?: string; name?: string; emailVerified: boolean; appleRefreshToken?: string }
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

  async function seedWorkspaceWithInvitation(invitedEmail: string, role: "admin" | "agent") {
    return await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Target", createdAt: now });
      const ownerId = await ctx.db.insert("users", {
        email: "owner@example.com",
        workspaceId,
        role: "admin",
        createdAt: now,
        emailVerificationTime: now,
      });
      await ctx.db.insert("workspaceMembers", {
        userId: ownerId,
        workspaceId,
        role: "admin",
        createdAt: now,
      });
      const invitationId = await ctx.db.insert("workspaceInvitations", {
        workspaceId,
        email: invitedEmail,
        role,
        invitedBy: ownerId,
        status: "pending",
        createdAt: now,
      });
      return { workspaceId, invitationId };
    });
  }

  async function membershipsOf(userId: Id<"users">) {
    return await t.run(async (ctx) =>
      ctx.db
        .query("workspaceMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    );
  }

  it("an e-mail code sign-up gives no session until the code is entered", async () => {
    const email = "new-user@example.com";

    const request = await requestCode(email);
    expect(request.tokens ?? null).toBeNull();

    const pendingUser = await findUser(email);
    expect(pendingUser).not.toBeNull();
    expect(pendingUser!.emailVerificationTime).toBeUndefined();

    const verified = await enterCode(email, lastCodeSentTo(email));
    expect(verified.tokens?.token).toEqual(expect.any(String));

    const verifiedUser = await findUser(email);
    expect(verifiedUser!.emailVerificationTime).toEqual(expect.any(Number));
  });

  it("a wrong code gives no session", async () => {
    const email = "wrong-code@example.com";
    await requestCode(email);
    const realCode = lastCodeSentTo(email);
    const wrongCode = realCode === "000000" ? "111111" : "000000";

    await expect(enterCode(email, wrongCode)).rejects.toThrow();
    expect((await findUser(email))!.emailVerificationTime).toBeUndefined();
  });

  it("an account with an unverified address joins no workspace it was invited to", async () => {
    const email = "invited@example.com";
    const { workspaceId, invitationId } = await seedWorkspaceWithInvitation(email, "admin");

    await requestCode(email);

    const user = await findUser(email);
    const memberships = await membershipsOf(user!._id);
    expect(memberships.map((m) => m.workspaceId)).not.toContain(workspaceId);
    const invitation = await t.run(async (ctx) => ctx.db.get(invitationId));
    expect(invitation!.status).toBe("pending");
  });

  it("verifying the address does not accept invitations on its own", async () => {
    const email = "invited-verified@example.com";
    const { workspaceId, invitationId } = await seedWorkspaceWithInvitation(email, "agent");

    await requestCode(email);
    await enterCode(email, lastCodeSentTo(email));

    const user = await findUser(email);
    const memberships = await membershipsOf(user!._id);
    expect(memberships.map((m) => m.workspaceId)).not.toContain(workspaceId);
    const invitation = await t.run(async (ctx) => ctx.db.get(invitationId));
    expect(invitation!.status).toBe("pending");
  });

  it("an invitation is accepted only by its verified owner, explicitly", async () => {
    const email = "explicit@example.com";
    const { workspaceId, invitationId } = await seedWorkspaceWithInvitation(email, "agent");

    await requestCode(email);
    const user = await findUser(email);
    const sessionId = await t.run(async (ctx) =>
      ctx.db.insert("authSessions", { userId: user!._id, expirationTime: Date.now() + 60_000 })
    );
    const asUser = t.withIdentity({ subject: `${user!._id}|${sessionId}` });

    await expect(
      asUser.mutation(api.workspaceMembers.acceptInvitation, { invitationId })
    ).rejects.toThrow(/Verify your email address/);
    expect(await asUser.query(api.workspaceMembers.getPendingInvitations, {})).toEqual([]);

    await enterCode(email, lastCodeSentTo(email));

    const pending = await asUser.query(api.workspaceMembers.getPendingInvitations, {});
    expect(pending.map((inv: { _id: Id<"workspaceInvitations"> }) => inv._id)).toEqual([
      invitationId,
    ]);
    await asUser.mutation(api.workspaceMembers.acceptInvitation, { invitationId });

    const memberships = await membershipsOf(user!._id);
    expect(memberships.map((m) => m.workspaceId)).toContain(workspaceId);
  });

  it("an end-to-end account signs in with the code kept on a test deployment", async () => {
    const previous = process.env.ALLOW_TEST_DATA;
    process.env.ALLOW_TEST_DATA = "true";
    try {
      const email = "e2e_flow@test.example.com";
      await requestCode(email);
      expect(sentEmails).toEqual([]);

      const { code } = (await t.mutation(internal.testing.helpers.takeTestEmailCode, {
        email,
      })) as { code: string };
      const signedIn = await enterCode(email, code);
      expect(signedIn.tokens?.token).toEqual(expect.any(String));
    } finally {
      if (previous === undefined) delete process.env.ALLOW_TEST_DATA;
      else process.env.ALLOW_TEST_DATA = previous;
    }
  });

  it("a first OAuth sign-in creates a verified user with a workspace", async () => {
    const email = "oauth-new@example.com";
    await completeOAuth("google", "google-1", { email, name: "Ada", emailVerified: true });

    const user = await findUser(email);
    expect(user).not.toBeNull();
    expect(user!.name).toBe("Ada");
    expect(user!.emailVerificationTime).toEqual(expect.any(Number));
    const memberships = await membershipsOf(user!._id);
    expect(memberships).toHaveLength(1);
    expect(memberships[0].role).toBe("admin");
  });

  it("an OAuth sign-in with a verified address links to the existing account", async () => {
    const email = "existing@example.com";
    await requestCode(email);
    await enterCode(email, lastCodeSentTo(email));
    const existing = await findUser(email);

    await completeOAuth("github", "github-1", { email, emailVerified: true });

    const users = await t.run(async (ctx) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .collect()
    );
    expect(users.map((u) => u._id)).toEqual([existing!._id]);
    const accounts = await t.run(async (ctx) =>
      ctx.db
        .query("authAccounts")
        .withIndex("userIdAndProvider", (q) => q.eq("userId", existing!._id))
        .collect()
    );
    expect(accounts.map((a) => a.provider).sort()).toEqual(["github", "resend-otp"]);
    expect(await membershipsOf(existing!._id)).toHaveLength(1);
  });

  it("an OAuth account without a verified address cannot take over an account", async () => {
    const email = "victim@example.com";
    const victimId = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Victim", createdAt: now });
      return await ctx.db.insert("users", {
        email,
        workspaceId,
        role: "admin",
        createdAt: now,
        emailVerificationTime: now,
      });
    });

    await expect(
      completeOAuth("github", "github-attacker", { email, emailVerified: false })
    ).rejects.toThrow();

    const accounts = await t.run(async (ctx) =>
      ctx.db
        .query("authAccounts")
        .withIndex("userIdAndProvider", (q) => q.eq("userId", victimId))
        .collect()
    );
    expect(accounts).toEqual([]);
  });

  it("keeps the latest Apple refresh token of an account, to revoke it on deletion (#442)", async () => {
    const email = "apple@example.com";
    const profile = { email, emailVerified: true };
    await completeOAuth("apple", "apple-1", { ...profile, appleRefreshToken: "rt-1" });
    await completeOAuth("apple", "apple-1", { ...profile, appleRefreshToken: "rt-2" });
    // A sign-in without a new token (none sent by Apple) keeps the stored one
    await completeOAuth("apple", "apple-1", profile);
    await completeOAuth("google", "google-1", { ...profile, appleRefreshToken: "not-apple" });

    const user = await findUser(email);
    const tokens = await t.run(async (ctx) => ctx.db.query("appleSignInTokens").collect());
    expect(tokens).toEqual([expect.objectContaining({ userId: user!._id, refreshToken: "rt-2" })]);
  });
});

describe("OAuth profiles", () => {
  it("keeps only the primary verified GitHub address", () => {
    expect(
      pickVerifiedGitHubEmail([
        { email: "other@example.com", primary: false, verified: true },
        { email: "main@example.com", primary: true, verified: true },
      ])
    ).toBe("main@example.com");
    expect(
      pickVerifiedGitHubEmail([{ email: "main@example.com", primary: true, verified: false }])
    ).toBeUndefined();
  });

  it("reads Google's email_verified claim", () => {
    expect(googleProfile({ sub: "1", email: "a@example.com", email_verified: true })).toMatchObject(
      {
        id: "1",
        email: "a@example.com",
        emailVerified: true,
      }
    );
    expect(
      googleProfile({ sub: "1", email: "a@example.com", email_verified: false }).emailVerified
    ).toBe(false);
  });

  it("reads Apple's name on the first sign-in and its string email_verified claim", () => {
    const profile = appleProfile({
      sub: "apple-1",
      email: "relay@privaterelay.appleid.com",
      email_verified: "true",
      user: { name: { firstName: "Ada", lastName: "Lovelace" } },
    });
    expect(profile).toMatchObject({ id: "apple-1", name: "Ada Lovelace", emailVerified: true });
    expect(appleProfile({ sub: "apple-1", email: "x@example.com" }).name).toBeUndefined();
  });

  it("passes Apple's refresh token on, only when Apple sent one", () => {
    const claims = { sub: "apple-1", email: "x@example.com", email_verified: true };
    expect(appleProfile(claims, { refresh_token: "rt-1" }).appleRefreshToken).toBe("rt-1");
    expect(appleProfile(claims, {})).not.toHaveProperty("appleRefreshToken");
    expect(appleProfile(claims)).not.toHaveProperty("appleRefreshToken");
  });
});

describe("OAuth redirect", () => {
  const site = "https://app.answel.com";

  it("accepts the web app and the mobile app scheme", () => {
    expect(resolveAuthRedirect("/inbox", site, false)).toBe("https://app.answel.com/inbox");
    expect(resolveAuthRedirect("https://app.answel.com/login?x=1", site, false)).toBe(
      "https://app.answel.com/login?x=1"
    );
    expect(resolveAuthRedirect("answel://auth", site, false)).toBe("answel://auth");
  });

  it("refuses other destinations", () => {
    expect(() => resolveAuthRedirect("https://evil.example.com", site, false)).toThrow();
    expect(() => resolveAuthRedirect("https://app.answel.com.evil.com", site, false)).toThrow();
    expect(() => resolveAuthRedirect("//evil.example.com", site, false)).toThrow();
    expect(() => resolveAuthRedirect("exp://192.168.1.2:8081", site, false)).toThrow();
  });

  it("accepts Expo Go only on test deployments", () => {
    expect(resolveAuthRedirect("exp://192.168.1.2:8081", site, true)).toBe(
      "exp://192.168.1.2:8081"
    );
  });
});

describe("sign-in codes of end-to-end accounts", () => {
  const previous = process.env.ALLOW_TEST_DATA;
  afterAll(() => {
    if (previous === undefined) delete process.env.ALLOW_TEST_DATA;
    else process.env.ALLOW_TEST_DATA = previous;
  });

  it("are kept on a test deployment and read once", async () => {
    process.env.ALLOW_TEST_DATA = "true";
    const t = convexTest(schema, modules);
    const email = "e2e_worker@test.example.com";
    await t.run(async (ctx) => {
      await ctx.db.insert("testEmailCodes", { email, code: "123456", createdAt: 1 });
    });
    await t.mutation(internal.testing.helpers.recordTestEmailCode, { email, code: "654321" });

    expect(await t.mutation(internal.testing.helpers.takeTestEmailCode, { email })).toEqual({
      code: "654321",
    });
    await expect(
      t.mutation(internal.testing.helpers.takeTestEmailCode, { email })
    ).rejects.toThrow();
  });

  it("are refused outside a test deployment or for other addresses", async () => {
    const t = convexTest(schema, modules);
    process.env.ALLOW_TEST_DATA = "false";
    await expect(
      t.mutation(internal.testing.helpers.recordTestEmailCode, {
        email: "e2e@test.example.com",
        code: "1",
      })
    ).rejects.toThrow();
    process.env.ALLOW_TEST_DATA = "true";
    await expect(
      t.mutation(internal.testing.helpers.recordTestEmailCode, {
        email: "a@example.com",
        code: "1",
      })
    ).rejects.toThrow();
  });
});
