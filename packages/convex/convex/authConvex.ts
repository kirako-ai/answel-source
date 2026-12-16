import { convexAuth, type ConvexAuthConfig } from "@convex-dev/auth/server";
import { makeFunctionReference, type GenericActionCtx } from "convex/server";
import type { DataModel } from "./_generated/dataModel";
import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { Email } from "@convex-dev/auth/providers/Email";
import Apple from "@auth/core/providers/apple";
import GitHub from "@auth/core/providers/github";
import Google from "@auth/core/providers/google";
import { alphabet, generateRandomString } from "oslo/crypto";
import { Resend as ResendAPI } from "resend";
import type { DatabaseWriter } from "./_generated/server";
import { createError } from "./utils/errors";
import { buildSignInCodeEmail, emailFrom } from "./email";
import {
  createOwnWorkspace,
  defaultWorkspaceName,
  hasPendingInvitation,
} from "./lib/signupWorkspace";
import { REVIEW_DEMO_PROVIDER_ID, authorizeReviewDemo, reviewDemoCrypto } from "./reviewDemo";
import { rememberAppleRefreshToken } from "./lib/appleSignIn";

const EMAIL_CODE_MAX_AGE_SECONDS = 60 * 10; // 10 minutes
const E2E_EMAIL_SUFFIX = "@test.example.com";
const MOBILE_APP_SCHEME = "answel://";
const EXPO_DEV_SCHEME = "exp://";
const RECORD_TEST_EMAIL_CODE_REF = makeFunctionReference<
  "mutation",
  { email: string; code: string },
  null
>("testing/helpers:recordTestEmailCode");

// Passwordless sign-in: a 6-digit code e-mailed to the address
const ResendOTP = Email({
  id: "resend-otp",
  apiKey: process.env.AUTH_RESEND_KEY || process.env.RESEND_API_KEY,
  maxAge: EMAIL_CODE_MAX_AGE_SECONDS,
  async generateVerificationToken() {
    return generateRandomString(6, alphabet("0-9"));
  },
  sendVerificationRequest,
});

// App Store and Google Play reviewers: one fixed address and access code, set in the Convex
// environment, for the demo account only (#36, reviewDemo.ts). Refuses everything otherwise.
const ReviewDemo = ConvexCredentials<DataModel>({
  id: REVIEW_DEMO_PROVIDER_ID,
  authorize: async (params, ctx) => await authorizeReviewDemo(params, ctx),
  crypto: reviewDemoCrypto,
});

type OAuthProfile = {
  id: string;
  name?: string;
  email?: string;
  image?: string;
  emailVerified: boolean;
};

// Google (OIDC id_token claims). Only an address Google has verified may sign in.
export function googleProfile(claims: Record<string, unknown>): OAuthProfile {
  return {
    id: String(claims.sub),
    name: typeof claims.name === "string" ? claims.name : undefined,
    email: typeof claims.email === "string" ? claims.email : undefined,
    image: typeof claims.picture === "string" ? claims.picture : undefined,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
  };
}

// Apple (id_token claims, plus the `user` form field Apple sends on the first sign-in only).
// The refresh token rides along to `createOrUpdateUser`, which keeps it to revoke answel's
// access at Apple when the account is deleted (#442, App Review guideline 5.1.1(v)).
export function appleProfile(
  claims: Record<string, unknown>,
  tokens?: { refresh_token?: unknown }
): OAuthProfile & { appleRefreshToken?: string } {
  const user = claims.user as { name?: { firstName?: string; lastName?: string } } | undefined;
  const fullName = [user?.name?.firstName, user?.name?.lastName].filter(Boolean).join(" ").trim();
  const refreshToken = tokens?.refresh_token;
  return {
    id: String(claims.sub),
    name: fullName || undefined,
    email: typeof claims.email === "string" ? claims.email : undefined,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    ...(typeof refreshToken === "string" && refreshToken
      ? { appleRefreshToken: refreshToken }
      : {}),
  };
}

type CreateOrUpdateUser = NonNullable<
  NonNullable<ConvexAuthConfig["callbacks"]>["createOrUpdateUser"]
>;

type GitHubEmail = { email: string; primary: boolean; verified: boolean };

// GitHub may return an unverified address: only the primary verified one is trusted.
export function pickVerifiedGitHubEmail(emails: GitHubEmail[]): string | undefined {
  return emails.find((entry) => entry.primary && entry.verified)?.email;
}

async function githubProfile(
  profile: Record<string, unknown>,
  tokens: { access_token?: string }
): Promise<OAuthProfile> {
  let email: string | undefined;
  if (tokens.access_token) {
    const response = await fetch("https://api.github.com/user/emails", {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        "User-Agent": "answel",
      },
    });
    if (response.ok) {
      email = pickVerifiedGitHubEmail((await response.json()) as GitHubEmail[]);
    }
  }
  const name = typeof profile.name === "string" && profile.name ? profile.name : profile.login;
  return {
    id: String(profile.id),
    name: typeof name === "string" ? name : undefined,
    email,
    image: typeof profile.avatar_url === "string" ? profile.avatar_url : undefined,
    emailVerified: email !== undefined,
  };
}

// Where Convex Auth may send the browser after an OAuth sign-in: the web app (SITE_URL)
// or the mobile app (its URL scheme; Expo Go's scheme on test deployments only).
export function resolveAuthRedirect(
  redirectTo: string,
  siteUrl: string,
  allowExpoDev: boolean
): string {
  const baseUrl = siteUrl.replace(/\/$/, "");
  if ((redirectTo.startsWith("/") && !redirectTo.startsWith("//")) || redirectTo.startsWith("?")) {
    return `${baseUrl}${redirectTo}`;
  }
  if (redirectTo.startsWith(baseUrl)) {
    const next = redirectTo[baseUrl.length];
    if (next === undefined || next === "/" || next === "?") {
      return redirectTo;
    }
  }
  if (redirectTo.startsWith(MOBILE_APP_SCHEME)) {
    return redirectTo;
  }
  if (allowExpoDev && redirectTo.startsWith(EXPO_DEV_SCHEME)) {
    return redirectTo;
  }
  throw new Error(`Invalid redirectTo: ${redirectTo}`);
}

async function sendVerificationRequest(
  {
    identifier: email,
    provider,
    token,
  }: {
    identifier: string;
    provider: { apiKey?: string };
    token: string;
  },
  // Convex Auth passes its action context as a second argument (not in Auth.js's type).
  ctx?: Pick<GenericActionCtx<DataModel>, "runMutation">
) {
  // End-to-end accounts use the reserved test.example.com domain, which never receives mail.
  // On a test deployment, keep the code instead: the suite reads it through testAdmin.
  if (process.env.ALLOW_TEST_DATA === "true" && email.toLowerCase().endsWith(E2E_EMAIL_SUFFIX)) {
    if (!ctx) {
      throw new Error("Missing action context to record the test sign-in code");
    }
    await ctx.runMutation(RECORD_TEST_EMAIL_CODE_REF, { email, code: token });
    return;
  }

  const resend = new ResendAPI(provider.apiKey);
  const message = buildSignInCodeEmail(token);
  const { error } = await resend.emails.send({
    from: emailFrom(),
    to: [email],
    subject: message.subject,
    html: message.html,
    text: message.text,
  });

  if (error) {
    throw new Error(JSON.stringify(error));
  }
}

// Convex Auth setup: e-mail code, Google, GitHub and Apple. No password (decision of 2026-12-11).
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    ResendOTP,
    ReviewDemo,
    Google({ profile: googleProfile }),
    GitHub({ profile: githubProfile }),
    Apple({ profile: appleProfile }),
  ],
  callbacks: {
    async redirect({ redirectTo }) {
      return resolveAuthRedirect(
        redirectTo,
        process.env.SITE_URL ?? "",
        process.env.ALLOW_TEST_DATA === "true"
      );
    },
    // Create workspace and membership when a new user signs up, unless an invitation waits.
    // E-mail code: called when the code is requested (address not proven yet), and again
    // with `emailVerified` once the code has been entered; no session exists before that.
    // Google, GitHub, Apple: called once, with the address the provider has verified.
    async createOrUpdateUser(ctx, args) {
      const userId = await createOrUpdateAnswelUser(ctx, args);
      if (args.type === "oauth" && args.provider.id === "apple") {
        await rememberAppleRefreshToken(
          ctx.db as DatabaseWriter,
          userId,
          args.profile.appleRefreshToken
        );
      }
      return userId;
    },
  },
});

const createOrUpdateAnswelUser: CreateOrUpdateUser = async (ctx, args) => {
  // Typed database writer for schema-aware index queries
  const db = ctx.db as DatabaseWriter;
  const emailVerified = args.profile.emailVerified === true;
  const isOAuth = args.type === "oauth";

  // An OAuth account without a verified address could take over an existing user
  if (isOAuth && !emailVerified) {
    throw createError("INVALID_INPUT", "This account has no verified email address");
  }

  // Check if user already exists via this auth method
  if (args.existingUserId) {
    const existingUser = await db.get(args.existingUserId);
    const profileName = args.profile.name as string | undefined; // profile.name is Record<string, unknown>
    if (existingUser) {
      const updates: { name?: string; emailVerificationTime?: number } = {};
      if (profileName && !existingUser.name) {
        updates.name = profileName;
      }
      if (emailVerified && existingUser.emailVerificationTime === undefined) {
        updates.emailVerificationTime = Date.now();
      }
      if (Object.keys(updates).length > 0) {
        await db.patch(args.existingUserId, updates);
      }
    }
    return args.existingUserId;
  }

  const email = args.profile.email;
  if (!email) {
    throw createError("INVALID_INPUT", "Email is required for signup");
  }
  const normalizedEmail = email.toLowerCase().trim();
  const rawName = args.profile.name as string | undefined;
  const name = rawName?.trim() || undefined;
  const rawWorkspaceName = args.profile.workspaceName as string | undefined;
  const workspaceName = rawWorkspaceName?.trim() || undefined;

  // Check if user exists with same email (different auth method)
  const existingUserByEmail = await db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", normalizedEmail))
    .first();

  if (existingUserByEmail) {
    // Linking is safe: an e-mail code account gets no session before its owner enters
    // the code, and an OAuth account reaches here only with a verified address.
    const updates: { name?: string; emailVerificationTime?: number } = {};
    if (name && !existingUserByEmail.name) {
      updates.name = name;
    }
    if (emailVerified && existingUserByEmail.emailVerificationTime === undefined) {
      updates.emailVerificationTime = Date.now();
    }
    if (Object.keys(updates).length > 0) {
      await db.patch(existingUserByEmail._id, updates);
    }
    return existingUserByEmail._id;
  }

  // New user
  const now = Date.now();
  const image = args.profile.image as string | undefined;
  const userId = await db.insert("users", {
    email: normalizedEmail,
    name,
    ...(image ? { image } : {}),
    ...(emailVerified ? { emailVerificationTime: now } : {}),
    createdAt: now,
  });

  // Invited address (#380): no workspace of its own. Once signed in with the address
  // proven, the person accepts the invitation (workspaceMembers.acceptInvitation) and
  // lands in the inviting workspace. Skipping the workspace grants nothing: an e-mail code
  // account has no session before its owner enters the code, and invitations still
  // require a verified address.
  if (await hasPendingInvitation(db, normalizedEmail)) {
    return userId;
  }

  const resolvedWorkspaceName =
    workspaceName && workspaceName.length > 0
      ? workspaceName
      : defaultWorkspaceName(name, normalizedEmail);
  await createOwnWorkspace(db, userId, resolvedWorkspaceName, now);

  return userId;
};
