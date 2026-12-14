import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { readSetCookies } from "../convex/oauthSignInReplay";

const modules = import.meta.glob("../convex/**/*.ts");

const ENV = {
  AUTH_GITHUB_ID: "test-github-client",
  AUTH_GITHUB_SECRET: "test-github-secret",
  CONVEX_SITE_URL: "https://example.convex.site",
  SITE_URL: "https://app.example.com",
};
const savedEnv: Record<string, string | undefined> = {};

type TestConvex = ReturnType<typeof convexTest>;
let t: TestConvex;

beforeAll(() => {
  for (const [key, value] of Object.entries(ENV)) {
    savedEnv[key] = process.env[key];
    process.env[key] = value;
  }
});

afterAll(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

beforeEach(() => {
  t = convexTest(schema, modules);
});

async function createVerifier(): Promise<Id<"authVerifiers">> {
  return await t.run(async (ctx) => await ctx.db.insert("authVerifiers", {}));
}

async function readSignature(verifier: Id<"authVerifiers">): Promise<string | undefined> {
  return await t.run(async (ctx) => (await ctx.db.get(verifier))?.signature);
}

function signInPath(verifier: string): string {
  return `/api/auth/signin/github?code=${verifier}&redirectTo=${encodeURIComponent("/")}`;
}

async function describeResponse(response: Response) {
  return {
    status: response.status,
    location: response.headers.get("Location"),
    cookies: readSetCookies(response.headers),
  };
}

describe("OAuth sign-in start", () => {
  it("redirects to the provider with its cookies and signs the verifier", async () => {
    const verifier = await createVerifier();
    const response = await describeResponse(await t.fetch(signInPath(verifier)));

    expect(response.status).toBe(302);
    expect(response.location).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize\?/);
    expect(response.cookies.some((cookie) => cookie.includes("RedirectTo="))).toBe(true);
    expect(await readSignature(verifier)).toBeTypeOf("string");
  });

  it("answers a repeated request with the first response and keeps the first signature", async () => {
    const verifier = await createVerifier();
    const first = await describeResponse(await t.fetch(signInPath(verifier)));
    const signature = await readSignature(verifier);

    const second = await describeResponse(await t.fetch(signInPath(verifier)));

    expect(second).toEqual(first);
    expect(await readSignature(verifier)).toBe(signature);
  });

  it("gives concurrent requests for one verifier the same response", async () => {
    const verifier = await createVerifier();
    const [first, second] = await Promise.all([
      t.fetch(signInPath(verifier)).then(describeResponse),
      t.fetch(signInPath(verifier)).then(describeResponse),
    ]);

    expect(first.status).toBe(302);
    expect(second).toEqual(first);
  });

  it("starts a distinct sign-in for each verifier", async () => {
    const first = await describeResponse(await t.fetch(signInPath(await createVerifier())));
    const second = await describeResponse(await t.fetch(signInPath(await createVerifier())));

    expect(second.location).not.toBe(first.location);
  });

  it("leaves an unknown verifier to Convex Auth and stores nothing", async () => {
    const verifier = await createVerifier();
    await t.run(async (ctx) => await ctx.db.delete(verifier));

    const response = await t.fetch(signInPath(verifier));

    // Convex Auth answers "Invalid verifier" with a 500, unchanged by the wrapper.
    expect(response.status).toBe(500);
    const stored = await t.run(async (ctx) => await ctx.db.query("authSignInReplays").collect());
    expect(stored).toEqual([]);
  });
});

describe("readSetCookies", () => {
  it("splits joined Set-Cookie headers without cutting Expires dates", () => {
    const headers = {
      get: () =>
        "a=1; Path=/; Expires=Mon, 14 Dec 2026 12:00:00 GMT; HttpOnly, __Host-b=2; Path=/; Secure",
    } as unknown as Headers;

    expect(readSetCookies(headers)).toEqual([
      "a=1; Path=/; Expires=Mon, 14 Dec 2026 12:00:00 GMT; HttpOnly",
      "__Host-b=2; Path=/; Secure",
    ]);
  });
});
