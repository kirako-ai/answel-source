export type OAuthProviderId = "google" | "github" | "apple";

/** OAuth sign-in buttons, in display order. `id` is the Convex Auth provider id. */
export const OAUTH_PROVIDERS: ReadonlyArray<{ id: OAuthProviderId; label: string }> = [
  { id: "google", label: "Continue with Google" },
  { id: "github", label: "Continue with GitHub" },
  { id: "apple", label: "Continue with Apple" },
];

type ConvexSignIn = (
  provider: string,
  params: { redirectTo: string } | { code: string }
) => Promise<{ signingIn: boolean; redirect?: URL }>;

type OpenAuthSession = (
  url: string,
  redirectUrl: string
) => Promise<{ type: string; url?: string }>;

export type OAuthSignInOutcome = "signed-in" | "cancelled";

/** Reads one query parameter from a URL, custom schemes (answel://, exp://) included. */
export function getQueryParam(url: string, name: string): string | null {
  const queryStart = url.indexOf("?");
  if (queryStart === -1) {
    return null;
  }
  const hashStart = url.indexOf("#", queryStart);
  const query = url.slice(queryStart + 1, hashStart === -1 ? undefined : hashStart);
  for (const pair of query.split("&")) {
    const [key, value = ""] = pair.split("=");
    if (decodeURIComponent(key) === name) {
      return decodeURIComponent(value.replace(/\+/g, " "));
    }
  }
  return null;
}

/**
 * Convex Auth OAuth flow for React Native: the server returns the provider's URL, the app opens
 * it in an auth browser session, the server redirects back to `redirectTo` with a one-time
 * `code`, and that code is exchanged for a session.
 */
export async function runOAuthSignIn(
  provider: OAuthProviderId,
  {
    signIn,
    openAuthSession,
    redirectTo,
  }: { signIn: ConvexSignIn; openAuthSession: OpenAuthSession; redirectTo: string }
): Promise<OAuthSignInOutcome> {
  const { redirect } = await signIn(provider, { redirectTo });
  if (!redirect) {
    throw new Error("Sign-in could not be started");
  }

  const result = await openAuthSession(redirect.toString(), redirectTo);
  if (result.type !== "success" || !result.url) {
    return "cancelled";
  }

  const code = getQueryParam(result.url, "code");
  if (!code) {
    throw new Error("Sign-in failed: no code was returned");
  }

  await signIn(provider, { code });
  return "signed-in";
}
