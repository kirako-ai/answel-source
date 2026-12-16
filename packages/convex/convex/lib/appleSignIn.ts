import type { Id } from "../_generated/dataModel";
import type { DatabaseWriter } from "../_generated/server";

/**
 * Revocation of Sign in with Apple when an account is deleted (#442).
 *
 * App Review guideline 5.1.1(v): an app offering Sign in with Apple must revoke the user's
 * tokens when the account is deleted, so that answel leaves the user's "Apps Using Apple ID"
 * list. Apple's revoke endpoint needs a token it issued to answel: Convex Auth keeps none, so
 * `createOrUpdateUser` stores the refresh token of each Apple sign-in in `appleSignInTokens`.
 * The token is useless without answel's client secret (`AUTH_APPLE_SECRET`, signed with
 * Kirako's private key), it is never returned to a client, and it is deleted with the account.
 *
 * Accounts created with Apple before this change have no stored token: they are revoked from
 * their next Apple sign-in on.
 */

const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";

/** Keeps the latest Apple refresh token of an account: one row per account. */
export async function rememberAppleRefreshToken(
  db: DatabaseWriter,
  userId: Id<"users">,
  refreshToken: unknown
): Promise<void> {
  if (typeof refreshToken !== "string" || !refreshToken) {
    return;
  }
  const now = Date.now();
  const existing = await db
    .query("appleSignInTokens")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  if (existing) {
    await db.patch(existing._id, { refreshToken, updatedAt: now });
    return;
  }
  await db.insert("appleSignInTokens", { userId, refreshToken, updatedAt: now });
}

export type AppleRevokeResult =
  | { outcome: "revoked" }
  | { outcome: "not_configured" }
  // Apple refused the request (bad client id or secret): retrying will not help
  | { outcome: "rejected"; status: number }
  // Network error, rate limit or Apple server error: worth another try
  | { outcome: "retry"; status?: number };

/** Asks Apple to revoke a refresh token. Apple answers 200 even for an unknown token. */
export async function revokeAppleRefreshToken(refreshToken: string): Promise<AppleRevokeResult> {
  const clientId = process.env.AUTH_APPLE_ID;
  const clientSecret = process.env.AUTH_APPLE_SECRET;
  if (!clientId || !clientSecret) {
    return { outcome: "not_configured" };
  }
  let response: Response;
  try {
    // Fixed Apple address: no egress guard needed (decision of 2026-12-16, #267)
    response = await fetch(APPLE_REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        token: refreshToken,
        token_type_hint: "refresh_token",
      }).toString(),
    });
  } catch {
    return { outcome: "retry" };
  }
  if (response.ok) {
    return { outcome: "revoked" };
  }
  if (response.status === 429 || response.status >= 500) {
    return { outcome: "retry", status: response.status };
  }
  return { outcome: "rejected", status: response.status };
}
