import { defineTable } from "convex/server";
import { v } from "convex/values";
import { helpCenterLanguageValidator } from "../lib/helpCenterLanguages";

export const authWorkspaceTables = {
  users: defineTable({
    // Standard Convex Auth fields
    email: v.optional(v.string()),
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    // Our custom fields for workspace integration
    avatarUrl: v.optional(v.string()),
    workspaceId: v.optional(v.id("workspaces")),
    role: v.optional(v.union(v.literal("admin"), v.literal("agent"))),
    createdAt: v.optional(v.number()),
    // Compatibility field for older records; new code should not write this value.
    passwordHash: v.optional(v.string()),
  })
    .index("by_email", ["email"])
    .index("by_workspace", ["workspaceId"]),

  // Latest Apple refresh token of an account that signs in with Apple, kept only to revoke
  // answel's access at Apple when the account is deleted (#442, lib/appleSignIn.ts).
  // Never returned to a client.
  appleSignInTokens: defineTable({
    userId: v.id("users"),
    refreshToken: v.string(),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  workspaces: defineTable({
    name: v.string(),
    createdAt: v.number(),
    // Workspace logo shown in the app (settings > workspace). The file stays in Convex storage
    // so it can be deleted when replaced or removed.
    logoUrl: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    allowedOrigins: v.optional(v.array(v.string())),
    helpCenterAccessPolicy: v.optional(v.union(v.literal("public"), v.literal("restricted"))),
    // Public help center identifier: help.answel.com/<helpCenterSlug> (#188). Unique.
    helpCenterSlug: v.optional(v.string()),
    // True while helpCenterSlug is the neutral one given at sign-up, before the workspace had
    // a name of its own (#470): the first rename replaces it with one made from the new name.
    // Cleared by that rename or when an admin sets the address.
    helpCenterSlugIsDefault: v.optional(v.boolean()),
    // Language of the articles as written (#189): "en", "fr", "es" or "de". English when missing.
    helpCenterDefaultLanguage: v.optional(helpCenterLanguageValidator),
    signupMode: v.optional(v.union(v.literal("invite-only"), v.literal("domain-allowlist"))),
    allowedDomains: v.optional(v.array(v.string())),
    // No longer read or written since passwords were removed (2026-12-11); kept for existing data.
    authMethods: v.optional(v.array(v.union(v.literal("password"), v.literal("otp")))),
    hostedOnboardingStatus: v.optional(
      v.union(v.literal("not_started"), v.literal("in_progress"), v.literal("completed"))
    ),
    hostedOnboardingCurrentStep: v.optional(v.number()),
    hostedOnboardingCompletedSteps: v.optional(v.array(v.string())),
    hostedOnboardingVerificationToken: v.optional(v.string()),
    hostedOnboardingVerificationTokenIssuedAt: v.optional(v.number()),
    hostedOnboardingWidgetVerifiedAt: v.optional(v.number()),
    hostedOnboardingVerificationEvents: v.optional(
      v.array(
        v.object({
          token: v.string(),
          origin: v.optional(v.string()),
          currentUrl: v.optional(v.string()),
          createdAt: v.number(),
        })
      )
    ),
    hostedOnboardingUpdatedAt: v.optional(v.number()),
    // Identity Verification (HMAC) fields
    identitySecret: v.optional(v.string()),
    identityVerificationEnabled: v.optional(v.boolean()),
    identityVerificationMode: v.optional(v.union(v.literal("optional"), v.literal("required"))),
    // Signed widget sessions (always on — sessionLifetimeMs configures per-workspace lifetime)
    sessionLifetimeMs: v.optional(v.number()),
    supportAttachmentCleanupScheduledAt: v.optional(v.number()),
    // Suspended by a Kirako platform admin for abuse (#416): read-only for its members, widget,
    // AI agent and sending stopped, whatever the subscription. Cleared on reactivation.
    suspendedAt: v.optional(v.number()),
    suspendedReason: v.optional(v.string()),
  })
    .index("by_name", ["name"])
    .index("by_created_at", ["createdAt"])
    .index("by_help_center_slug", ["helpCenterSlug"]),

  workspaceMembers: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    role: v.union(v.literal("owner"), v.literal("admin"), v.literal("agent"), v.literal("viewer")),
    permissions: v.optional(v.array(v.string())),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_workspace", ["workspaceId"])
    .index("by_user_workspace", ["userId", "workspaceId"]),

  workspaceInvitations: defineTable({
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role: v.union(v.literal("admin"), v.literal("agent"), v.literal("viewer")),
    invitedBy: v.id("users"),
    status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("declined")),
    createdAt: v.number(),
    // SHA-256 of the secret carried by the e-mail link (#380). The link alone may show which
    // workspace invites the address; the token itself is never stored.
    tokenHash: v.optional(v.string()),
  })
    .index("by_workspace", ["workspaceId"])
    .index("by_email", ["email"])
    .index("by_email_workspace", ["email", "workspaceId"])
    .index("by_token_hash", ["tokenHash"]),

  // Workspace API keys (#32). The key itself is shown once at creation and never stored:
  // only its SHA-256 fingerprint, and a short prefix to recognize it in the list.
  // An OAuth authorization of the MCP server (#270) is a row of kind "oauth": no key of its
  // own (its tokens are in oauthTokens), `createdBy` is the person who consented, `name` the
  // client's name and `prefix` the host it is known by.
  apiKeys: defineTable({
    workspaceId: v.id("workspaces"),
    name: v.string(),
    prefix: v.string(),
    // Absent for an OAuth authorization
    keyHash: v.optional(v.string()),
    scope: v.union(v.literal("read"), v.literal("read_write")),
    createdBy: v.id("users"),
    createdAt: v.number(),
    // Updated at most once a minute, see apiKeys:authenticate
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    revokedBy: v.optional(v.id("users")),
    // Absent for an API key
    kind: v.optional(v.literal("oauth")),
    oauthClientId: v.optional(v.id("oauthClients")),
  })
    // Active keys (revokedAt undefined) come first, so they are found without reading old ones
    .index("by_workspace_revoked", ["workspaceId", "revokedAt"])
    // API keys (kind undefined) and OAuth authorizations apart
    .index("by_workspace_and_kind_and_revoked_at", ["workspaceId", "kind", "revokedAt"])
    .index("by_created_by_and_oauth_client_id", ["createdBy", "oauthClientId"])
    .index("by_key_hash", ["keyHash"]),

  // OAuth clients of the MCP server (#270): registered dynamically (RFC 7591, `clientId`
  // issued here) or known by their metadata document (`clientId` is its https URL, fetched
  // again by an authorization request once `fetchedAt` is 10 minutes old). Public clients
  // only: PKCE, no secret.
  oauthClients: defineTable({
    clientId: v.string(),
    kind: v.union(v.literal("metadata_document"), v.literal("dynamic")),
    name: v.string(),
    redirectUris: v.array(v.string()),
    createdAt: v.number(),
    // Last registration, authorization request (recorded hourly), code or token request: a
    // client unused for longer than a refresh token lives is purged
    updatedAt: v.number(),
    // Last fetch of the metadata document
    fetchedAt: v.optional(v.number()),
    // First code exchanged: a client that never exchanged one is purged after a day unused
    usedAt: v.optional(v.number()),
  })
    .index("by_client_id", ["clientId"])
    .index("by_updated_at", ["updatedAt"])
    .index("by_used_at_and_updated_at", ["usedAt", "updatedAt"]),

  // Authorization requests waiting for the person's consent in the web app (#270), checked
  // and stored by the authorization endpoint. `requestId` is the opaque id in the consent URL.
  oauthAuthorizationRequests: defineTable({
    requestId: v.string(),
    clientId: v.id("oauthClients"),
    redirectUri: v.string(),
    state: v.optional(v.string()),
    codeChallenge: v.string(),
    // The client asked for write access, and for refresh tokens
    requestedWrite: v.boolean(),
    offlineAccess: v.boolean(),
    resource: v.string(),
    issuer: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index("by_request_id", ["requestId"])
    .index("by_client_id_and_expires_at", ["clientId", "expiresAt"])
    .index("by_expires_at", ["expiresAt"]),

  // Authorization codes (#270), single use, by SHA-256 fingerprint only. `grantId` is the
  // authorization created when the code was exchanged, revoked if the code is used again.
  oauthAuthorizationCodes: defineTable({
    codeHash: v.string(),
    clientId: v.id("oauthClients"),
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    scope: v.union(v.literal("read"), v.literal("read_write")),
    offlineAccess: v.boolean(),
    redirectUri: v.string(),
    codeChallenge: v.string(),
    resource: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
    grantId: v.optional(v.id("apiKeys")),
  })
    .index("by_code_hash", ["codeHash"])
    .index("by_workspace_id", ["workspaceId"])
    .index("by_expires_at", ["expiresAt"]),

  // Access and refresh tokens of the OAuth authorizations (#270), by SHA-256 fingerprint
  // only. An access token opens one workspace (its authorization's) on one resource (the MCP
  // server's address it was issued for). A refresh token is single use: `rotatedAt` marks one
  // already exchanged, whose reuse revokes the authorization.
  oauthTokens: defineTable({
    tokenHash: v.string(),
    kind: v.union(v.literal("access"), v.literal("refresh")),
    grantId: v.id("apiKeys"),
    workspaceId: v.id("workspaces"),
    resource: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    rotatedAt: v.optional(v.number()),
    // The client asked for offline_access: echoed in the scope of the refresh responses
    offlineAccess: v.optional(v.boolean()),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_grant_id", ["grantId"])
    .index("by_workspace_id", ["workspaceId"])
    .index("by_expires_at", ["expiresAt"]),

  // Request counters of the public API (#33), per workspace, per one-minute window and per
  // shard: each request increments one of several rows, so concurrent requests rarely write
  // the same document. Purged by a cron once their window is over. The anonymous OAuth
  // endpoints (#270) count here too, without a workspace.
  apiRateLimits: defineTable({
    // Absent for the OAuth endpoints
    workspaceId: v.optional(v.id("workspaces")),
    // "default" (every request) or "search"; for the OAuth endpoints, the endpoint and the
    // fingerprint of the client address ("oauth:authorize:<fingerprint>"), or "all"
    bucket: v.string(),
    windowStart: v.number(),
    shard: v.number(),
    count: v.number(),
  })
    .index("by_workspace_and_bucket_and_window_start_and_shard", [
      "workspaceId",
      "bucket",
      "windowStart",
      "shard",
    ])
    .index("by_window_start", ["windowStart"]),

  // Responses of the public API's writes sent with an `Idempotency-Key` header (#33), kept
  // 24 hours: the same request sent again gets the same response instead of acting twice.
  apiIdempotencyKeys: defineTable({
    workspaceId: v.id("workspaces"),
    // The API key that sent it: an Idempotency-Key is scoped to one API key
    keyId: v.id("apiKeys"),
    key: v.string(),
    operationId: v.string(),
    // SHA-256 of the operation and input of the first request, to refuse a reused key
    fingerprint: v.string(),
    status: v.number(),
    // JSON of the response body; absent when larger than 700 KB (UTF-8)
    body: v.optional(v.string()),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index("by_workspace_and_key_id_and_key", ["workspaceId", "keyId", "key"])
    .index("by_expires_at", ["expiresAt"]),

  // Sign-in codes of end-to-end accounts (@test.example.com) on a test deployment only,
  // which never receive mail: the suite reads them through testAdmin.
  testEmailCodes: defineTable({
    email: v.string(),
    code: v.string(),
    createdAt: v.number(),
  }).index("by_email", ["email"]),

  // First response of each OAuth sign-in start (/api/auth/signin/<provider>?code=<verifier>),
  // replayed to a duplicate request for the same verifier (oauthSignInReplay.ts). Kept for
  // two minutes: `response` is absent while the first request is still running.
  authSignInReplays: defineTable({
    verifier: v.string(),
    response: v.optional(
      v.object({
        status: v.number(),
        location: v.optional(v.string()),
        setCookies: v.array(v.string()),
      })
    ),
    expiresAt: v.number(),
  }).index("by_verifier", ["verifier"]),

  // OTP codes for password reset (kept for backward compatibility)
  otpCodes: defineTable({
    email: v.string(),
    code: v.string(),
    createdAt: v.number(),
    expiresAt: v.number(),
    used: v.boolean(),
  })
    .index("by_code", ["code"])
    .index("by_email", ["email"]),
};
