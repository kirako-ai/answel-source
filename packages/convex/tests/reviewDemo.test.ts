import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { readReviewDemoConfig } from "../convex/reviewDemo";

/** Sign-in of the App Store and Google Play reviewers with the demo account (#36). */

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async () => ({ error: null }) };
  },
}));

const modules = import.meta.glob("../convex/**/*.ts");

const DEMO_EMAIL = "review@answel.com";
const DEMO_CODE = "test-access-code-0123456789";
const ENV_KEYS = [
  "JWT_PRIVATE_KEY",
  "JWKS",
  "CONVEX_SITE_URL",
  "SITE_URL",
  "REVIEW_DEMO_EMAIL",
  "REVIEW_DEMO_CODE",
] as const;
const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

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
  process.env.REVIEW_DEMO_EMAIL = DEMO_EMAIL;
  process.env.REVIEW_DEMO_CODE = DEMO_CODE;
  t = convexTest(schema, modules);
});

async function reviewSignIn(email: string, code: string) {
  return (await t.action(api.auth.signIn, {
    provider: "review-demo",
    params: { email, code },
  })) as { tokens?: { token: string } | null };
}

async function demoUser() {
  return await t.run(async (ctx) =>
    ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", DEMO_EMAIL))
      .first()
  );
}

describe("readReviewDemoConfig", () => {
  it("needs both values and a code of 16 characters or more", () => {
    expect(readReviewDemoConfig({})).toBeNull();
    expect(readReviewDemoConfig({ REVIEW_DEMO_EMAIL: DEMO_EMAIL })).toBeNull();
    expect(
      readReviewDemoConfig({ REVIEW_DEMO_EMAIL: DEMO_EMAIL, REVIEW_DEMO_CODE: "short-code" })
    ).toBeNull();
    expect(
      readReviewDemoConfig({
        REVIEW_DEMO_EMAIL: " Review@Answel.com ",
        REVIEW_DEMO_CODE: DEMO_CODE,
      })
    ).toEqual({ email: DEMO_EMAIL, code: DEMO_CODE });
  });
});

describe("review demo account", () => {
  it("setup creates the account, its demo workspace with sample conversations and a trial", async () => {
    const first = await t.action(internal.reviewDemo.setup, {});
    expect(first.seeded).toBe(true);
    const state = await t.run(async (ctx) => ({
      workspace: await ctx.db.get(first.workspaceId),
      conversations: await ctx.db
        .query("conversations")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", first.workspaceId))
        .collect(),
      subscription: await ctx.db
        .query("workspaceSubscriptions")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", first.workspaceId))
        .first(),
    }));
    expect(state.workspace?.name).toBe("answel demo");
    expect(state.conversations).toHaveLength(3);
    expect(state.subscription?.status).toBe("trialing");
    expect(state.subscription!.trialEndsAt!).toBeGreaterThan(Date.now());

    // Run again before the next submission: same account, no second set of samples
    const second = await t.action(internal.reviewDemo.setup, {});
    expect(second).toEqual({ workspaceId: first.workspaceId, seeded: false });
  });

  it("signs the reviewer in with the demo address and code only", async () => {
    await t.action(internal.reviewDemo.setup, {});

    const signedIn = await reviewSignIn("Review@answel.com", DEMO_CODE);
    expect(signedIn.tokens?.token).toEqual(expect.any(String));

    await expect(reviewSignIn(DEMO_EMAIL, "wrong-code-0123456789")).rejects.toThrow(
      /Invalid email or access code/
    );
    await expect(reviewSignIn("someone@example.com", DEMO_CODE)).rejects.toThrow(
      /Invalid email or access code/
    );
  });

  it("takes the new code when setup runs after the code changed", async () => {
    await t.action(internal.reviewDemo.setup, {});
    process.env.REVIEW_DEMO_CODE = "rotated-access-code-9876543210";
    await t.action(internal.reviewDemo.setup, {});

    await expect(reviewSignIn(DEMO_EMAIL, DEMO_CODE)).rejects.toThrow();
    const signedIn = await reviewSignIn(DEMO_EMAIL, "rotated-access-code-9876543210");
    expect(signedIn.tokens?.token).toEqual(expect.any(String));
  });

  it("never takes over an existing account with the demo address", async () => {
    await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Real", createdAt: now });
      await ctx.db.insert("users", {
        email: DEMO_EMAIL,
        workspaceId,
        role: "admin",
        createdAt: now,
      });
    });
    await expect(t.action(internal.reviewDemo.setup, {})).rejects.toThrow(/already belongs/);
    await expect(reviewSignIn(DEMO_EMAIL, DEMO_CODE)).rejects.toThrow(
      /Invalid email or access code/
    );
  });

  it("refuses everything when the environment does not configure it", async () => {
    await t.action(internal.reviewDemo.setup, {});
    delete process.env.REVIEW_DEMO_CODE;
    await expect(reviewSignIn(DEMO_EMAIL, DEMO_CODE)).rejects.toThrow(
      /Invalid email or access code/
    );
    await expect(t.action(internal.reviewDemo.setup, {})).rejects.toThrow(/REVIEW_DEMO_CODE/);
  });

  it("stops working once the demo account belongs to a second workspace", async () => {
    await t.action(internal.reviewDemo.setup, {});
    const user = await demoUser();
    await t.run(async (ctx) => {
      const workspaceId = await ctx.db.insert("workspaces", {
        name: "Real",
        createdAt: Date.now(),
      });
      await ctx.db.insert("workspaceMembers", {
        userId: user!._id,
        workspaceId,
        role: "agent",
        createdAt: Date.now(),
      });
    });
    await expect(reviewSignIn(DEMO_EMAIL, DEMO_CODE)).rejects.toThrow(/demo workspace only/);
    await expect(t.action(internal.reviewDemo.setup, {})).rejects.toThrow(/exactly one workspace/);
  });

  it("cannot be invited or added to another workspace", async () => {
    await t.action(internal.reviewDemo.setup, {});
    const demo = await demoUser();
    const { workspaceId, ownerId } = await t.run(async (ctx) => {
      const now = Date.now();
      const workspaceId = await ctx.db.insert("workspaces", { name: "Customer", createdAt: now });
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
        role: "owner",
        createdAt: now,
      });
      return { workspaceId, ownerId };
    });
    await expect(
      t.mutation(internal.workspaceMembers.createInvitation, {
        inviterId: ownerId as Id<"users">,
        workspaceId,
        email: "REVIEW@answel.com",
        role: "agent",
      })
    ).rejects.toThrow(/reserved/);
    const owner = t.withIdentity({ subject: `${ownerId}|session` });
    await expect(
      owner.mutation(api.workspaceMembers.add, { userId: demo!._id, workspaceId, role: "agent" })
    ).rejects.toThrow(/reserved/);
  });
});
