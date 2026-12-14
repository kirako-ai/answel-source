import { describe, expect, it, vi } from "vitest";
import { OAUTH_PROVIDERS, getQueryParam, runOAuthSignIn } from "../oauthSignIn";

const REDIRECT_TO = "answel:///";
const PROVIDER_URL = new URL("https://example.convex.site/api/auth/signin/google?code=verifier");

function createDeps(callbackUrl: string | null) {
  const signIn = vi.fn(
    async (_provider: string, params: { redirectTo: string } | { code: string }) =>
      "redirectTo" in params ? { signingIn: false, redirect: PROVIDER_URL } : { signingIn: true }
  );
  const openAuthSession = vi.fn(async () =>
    callbackUrl === null ? { type: "cancel" } : { type: "success", url: callbackUrl }
  );
  return { signIn, openAuthSession, redirectTo: REDIRECT_TO };
}

describe("OAUTH_PROVIDERS", () => {
  it("offers Google, GitHub and Apple, in that order", () => {
    expect(OAUTH_PROVIDERS).toEqual([
      { id: "google", label: "Continue with Google" },
      { id: "github", label: "Continue with GitHub" },
      { id: "apple", label: "Continue with Apple" },
    ]);
  });
});

describe("runOAuthSignIn", () => {
  it.each(OAUTH_PROVIDERS.map((provider) => provider.id))(
    "runs the %s flow with its provider id and exchanges the returned code",
    async (providerId) => {
      const deps = createDeps(`${REDIRECT_TO}?code=abc123`);

      await expect(runOAuthSignIn(providerId, deps)).resolves.toBe("signed-in");

      expect(deps.signIn).toHaveBeenNthCalledWith(1, providerId, { redirectTo: REDIRECT_TO });
      expect(deps.openAuthSession).toHaveBeenCalledWith(PROVIDER_URL.toString(), REDIRECT_TO);
      expect(deps.signIn).toHaveBeenNthCalledWith(2, providerId, { code: "abc123" });
    }
  );

  it("stops without signing in when the browser session is dismissed", async () => {
    const deps = createDeps(null);

    await expect(runOAuthSignIn("github", deps)).resolves.toBe("cancelled");
    expect(deps.signIn).toHaveBeenCalledTimes(1);
  });

  it("fails when the redirect carries no code", async () => {
    const deps = createDeps(`${REDIRECT_TO}?error=access_denied`);

    await expect(runOAuthSignIn("apple", deps)).rejects.toThrow("no code");
    expect(deps.signIn).toHaveBeenCalledTimes(1);
  });

  it("fails when the server does not return a provider URL", async () => {
    const deps = createDeps(`${REDIRECT_TO}?code=abc123`);
    deps.signIn.mockResolvedValueOnce({ signingIn: false });

    await expect(runOAuthSignIn("google", deps)).rejects.toThrow("could not be started");
    expect(deps.openAuthSession).not.toHaveBeenCalled();
  });
});

describe("getQueryParam", () => {
  it("reads a parameter from app scheme and Expo Go URLs", () => {
    expect(getQueryParam("answel:///?code=abc", "code")).toBe("abc");
    expect(getQueryParam("exp://192.168.1.10:8081/--/?state=x&code=a%2Bb#frag", "code")).toBe(
      "a+b"
    );
  });

  it("returns null when the parameter is missing", () => {
    expect(getQueryParam("answel:///", "code")).toBeNull();
    expect(getQueryParam("answel:///?state=x", "code")).toBeNull();
  });
});
