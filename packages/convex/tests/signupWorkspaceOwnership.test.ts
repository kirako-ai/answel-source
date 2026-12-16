import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

// #467: whoever signs up owns the workspace created for them, and a migration gives an owner
// to the workspaces created before. #470: the help center address of a new workspace does not
// expose its creator's e-mail address or name.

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

const NEUTRAL_SLUG = /^workspace-[a-z0-9]{6}$/;

function lastCodeSentTo(email: string): string {
  const message = [...sentEmails]
    .reverse()
    .find((m) => (Array.isArray(m.to) ? m.to : [m.to]).includes(email));
  const match = message?.html.match(/>(\d{6})</);
  if (!match) {
    throw new Error(`No 6-digit code sent to ${email}`);
  }
  return match[1];
}

describe("workspace created at sign-up", () => {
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

  async function signUpWithCode(email: string) {
    await t.action(api.auth.signIn, { provider: "resend-otp", params: { email } });
    await t.action(api.auth.signIn, {
      provider: "resend-otp",
      params: { email, code: lastCodeSentTo(email) },
    });
  }

  async function signUpWithOAuth(providerAccountId: string, email: string, name?: string) {
    const signature = `sig-${providerAccountId}`;
    await t.run(async (ctx) => {
      await ctx.db.insert("authVerifiers", { signature });
    });
    await t.mutation(internal.auth.store, {
      args: {
        type: "userOAuth",
        provider: "google",
        providerAccountId,
        profile: { email, name, emailVerified: true },
        signature,
      },
    });
  }

  async function findUser(email: string) {
    const user = await t.run(async (ctx) =>
      ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first()
    );
    if (!user) {
      throw new Error(`No user ${email}`);
    }
    return user;
  }

  async function signedInAs(userId: Id<"users">) {
    const sessionId = await t.run(async (ctx) =>
      ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 60_000 })
    );
    return t.withIdentity({ subject: `${userId}|${sessionId}` });
  }

  async function ownWorkspace(email: string) {
    const user = await findUser(email);
    const memberships = await t.run(async (ctx) =>
      ctx.db
        .query("workspaceMembers")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()
    );
    expect(memberships).toHaveLength(1);
    const workspace = await t.run(async (ctx) => ctx.db.get(memberships[0].workspaceId));
    return { user, membership: memberships[0], workspace: workspace! };
  }

  async function getWorkspace(workspaceId: Id<"workspaces">) {
    return (await t.run(async (ctx) => ctx.db.get(workspaceId)))!;
  }

  it("makes the person who signs up with an e-mail code the owner (#467)", async () => {
    await signUpWithCode("founder@example.com");
    const { user, membership, workspace } = await ownWorkspace("founder@example.com");
    expect(membership.role).toBe("owner");
    expect(user.workspaceId).toBe(workspace._id);
    // users.role has no "owner": the legacy field keeps "admin"
    expect(user.role).toBe("admin");

    const asUser = await signedInAs(user._id);
    const members = await asUser.query(api.workspaceMembers.listByWorkspace, {
      workspaceId: workspace._id,
    });
    expect(members.map((m) => m.role)).toEqual(["owner"]);
  });

  it("makes the person who signs up with OAuth the owner (#467)", async () => {
    await signUpWithOAuth("google-owner", "oauth-owner@example.com", "Ada Lovelace");
    const { membership, workspace } = await ownWorkspace("oauth-owner@example.com");
    expect(membership.role).toBe("owner");
    expect(workspace.name).toBe("Ada Lovelace's Workspace");
  });

  it("makes the person who creates their first workspace the owner (#467)", async () => {
    await signUpWithOAuth("google-first", "first@example.com");
    const user = await findUser("first@example.com");
    // Left without workspace, as after an invitation revoked before it was accepted (#380)
    await t.run(async (ctx) => {
      const memberships = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect();
      for (const membership of memberships) {
        await ctx.db.delete(membership._id);
      }
    });
    const asUser = await signedInAs(user._id);
    const { workspaceId } = await asUser.mutation(api.auth.createFirstWorkspace, {
      name: "Acme Support",
    });
    const membership = await t.run(async (ctx) =>
      ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", user._id).eq("workspaceId", workspaceId)
        )
        .first()
    );
    expect(membership!.role).toBe("owner");
    // A name chosen at creation gives the address straight away
    const workspace = await getWorkspace(workspaceId);
    expect(workspace.helpCenterSlug).toBe("acme-support");
    expect(workspace.helpCenterSlugIsDefault).toBeUndefined();
  });

  it("gives a neutral help center address, without the e-mail address or name (#470)", async () => {
    await signUpWithCode("gauthier.recette-a@example.com");
    const coded = (await ownWorkspace("gauthier.recette-a@example.com")).workspace;
    expect(coded.name).toBe("My Workspace");
    expect(coded.helpCenterSlug).toMatch(NEUTRAL_SLUG);
    expect(coded.helpCenterSlug).not.toContain("gauthier");
    expect(coded.helpCenterSlugIsDefault).toBe(true);

    await signUpWithOAuth("google-named", "named@example.com", "Ada Lovelace");
    const named = (await ownWorkspace("named@example.com")).workspace;
    expect(named.helpCenterSlug).toMatch(NEUTRAL_SLUG);
    expect(named.helpCenterSlug).not.toContain("ada");
    expect(named.helpCenterSlug).not.toBe(coded.helpCenterSlug);
  });

  it("takes the address from the name chosen on the sign-up page (#470)", async () => {
    await signUpWithCode("recette@example.com");
    const { user, workspace } = await ownWorkspace("recette@example.com");
    const asUser = await signedInAs(user._id);
    await asUser.mutation(api.auth.completeSignupProfile, {
      name: "Gauthier",
      workspaceName: "Recette A",
    });

    const renamed = await getWorkspace(workspace._id);
    expect(renamed.name).toBe("Recette A");
    expect(renamed.helpCenterSlug).toBe("recette-a");
    expect(renamed.helpCenterSlugIsDefault).toBeUndefined();

    // Later renames keep the address that may already be shared
    await asUser.mutation(api.workspaces.rename, { workspaceId: workspace._id, name: "Recette B" });
    expect((await getWorkspace(workspace._id)).helpCenterSlug).toBe("recette-a");
  });

  it("keeps the neutral address when the workspace is renamed in the settings (#470)", async () => {
    // The neutral address may already be shared: a rename must not free it for another workspace
    await signUpWithOAuth("google-rename", "rename@example.com");
    const { user, workspace } = await ownWorkspace("rename@example.com");
    const asUser = await signedInAs(user._id);

    await asUser.mutation(api.workspaces.rename, { workspaceId: workspace._id, name: "Acme" });
    const renamed = await getWorkspace(workspace._id);
    expect(renamed.name).toBe("Acme");
    expect(renamed.helpCenterSlug).toBe(workspace.helpCenterSlug);
  });

  it("never replaces an address the admin set, even the neutral one (#470)", async () => {
    await signUpWithOAuth("google-custom", "custom@example.com");
    const { user, workspace } = await ownWorkspace("custom@example.com");
    const asUser = await signedInAs(user._id);

    await asUser.mutation(api.workspaces.updateHelpCenterSlug, {
      workspaceId: workspace._id,
      slug: workspace.helpCenterSlug!,
    });
    await asUser.mutation(api.workspaces.rename, { workspaceId: workspace._id, name: "Acme" });
    const kept = await getWorkspace(workspace._id);
    expect(kept.helpCenterSlug).toBe(workspace.helpCenterSlug);
    expect(kept.helpCenterSlugIsDefault).toBeUndefined();

    await signUpWithOAuth("google-custom-2", "custom2@example.com");
    const other = await ownWorkspace("custom2@example.com");
    const asOther = await signedInAs(other.user._id);
    await asOther.mutation(api.workspaces.updateHelpCenterSlug, {
      workspaceId: other.workspace._id,
      slug: "our-help",
    });
    await asOther.mutation(api.workspaces.rename, {
      workspaceId: other.workspace._id,
      name: "Globex",
    });
    expect((await getWorkspace(other.workspace._id)).helpCenterSlug).toBe("our-help");
  });
});

describe("migrations/promoteSignupAdminsToOwner (#467)", () => {
  let t: ReturnType<typeof convexTest>;

  beforeEach(() => {
    t = convexTest(schema, modules);
  });

  async function seedWorkspace(
    name: string,
    members: Array<{ role: "owner" | "admin" | "agent" | "viewer"; createdAt: number }>
  ) {
    return await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", { name, createdAt: 1 });
      const memberIds: Id<"workspaceMembers">[] = [];
      for (const [index, member] of members.entries()) {
        const userId = await ctx.db.insert("users", { email: `${name}-${index}@example.com` });
        memberIds.push(
          await ctx.db.insert("workspaceMembers", {
            userId,
            workspaceId,
            role: member.role,
            createdAt: member.createdAt,
          })
        );
      }
      return { workspaceId, memberIds };
    });
  }

  async function rolesOf(workspaceId: Id<"workspaces">) {
    return await t.run(async (ctx) =>
      (
        await ctx.db
          .query("workspaceMembers")
          .withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId))
          .collect()
      ).map((member) => ({ _id: member._id, role: member.role }))
    );
  }

  async function runToCompletion(batchSize?: number) {
    let cursor: string | null = null;
    let fixed = 0;
    let withoutAdmin = 0;
    for (;;) {
      const result: {
        fixed: number;
        withoutAdmin: number;
        isDone: boolean;
        continueCursor: string;
      } = await t.mutation(internal.migrations.promoteSignupAdminsToOwner.migrate, {
        cursor,
        batchSize,
      });
      fixed += result.fixed;
      withoutAdmin += result.withoutAdmin;
      if (result.isDone) {
        return { fixed, withoutAdmin };
      }
      cursor = result.continueCursor;
    }
  }

  it("promotes the oldest admin of a workspace without owner, and nothing else", async () => {
    const withoutOwner = await seedWorkspace("signup", [
      { role: "agent", createdAt: 5 },
      { role: "admin", createdAt: 30 },
      { role: "admin", createdAt: 10 },
    ]);
    const withOwner = await seedWorkspace("created", [
      { role: "admin", createdAt: 1 },
      { role: "owner", createdAt: 20 },
    ]);
    const agentsOnly = await seedWorkspace("agents", [{ role: "agent", createdAt: 1 }]);
    const ownerBefore = await rolesOf(withOwner.workspaceId);

    // One workspace per call: the cursor carries the migration through every page
    expect(await runToCompletion(1)).toEqual({ fixed: 1, withoutAdmin: 1 });

    const [agent, newerAdmin, oldestAdmin] = withoutOwner.memberIds;
    expect(await rolesOf(withoutOwner.workspaceId)).toEqual([
      { _id: agent, role: "agent" },
      { _id: newerAdmin, role: "admin" },
      { _id: oldestAdmin, role: "owner" },
    ]);
    expect(await rolesOf(withOwner.workspaceId)).toEqual(ownerBefore);
    expect(await rolesOf(agentsOnly.workspaceId)).toEqual([
      { _id: agentsOnly.memberIds[0], role: "agent" },
    ]);
  });

  it("changes nothing on a second pass", async () => {
    const { workspaceId } = await seedWorkspace("signup", [{ role: "admin", createdAt: 1 }]);
    expect(await runToCompletion()).toEqual({ fixed: 1, withoutAdmin: 0 });
    const after = await rolesOf(workspaceId);

    expect(await runToCompletion()).toEqual({ fixed: 0, withoutAdmin: 0 });
    expect(await rolesOf(workspaceId)).toEqual(after);
  });
});
