"use node";

import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { authAction } from "./lib/authWrappers";
import { encryptPushCredentialPayload } from "./lib/pushCrypto";
import { apnsEnvironmentValidator, type ApnsEnvironment } from "./lib/pushProviders";
import {
  parseAndValidateApnsCredentials,
  parseAndValidateFcmServiceAccountJson,
} from "./push/credentialsValidation";

const PERMISSION = "settings.integrations" as const;

type SaveEncryptedFcmArgs = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  encryptedCredentials: string;
};

type SaveEncryptedApnsArgs = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  encryptedCredentials: string;
  defaultEnvironment: ApnsEnvironment;
};

const SAVE_ENCRYPTED_FCM_REF = makeFunctionReference<
  "mutation",
  SaveEncryptedFcmArgs,
  { configuredAt: number }
>("pushCredentials:saveEncryptedFcm") as unknown as FunctionReference<
  "mutation",
  "internal",
  SaveEncryptedFcmArgs,
  { configuredAt: number }
>;

const SAVE_ENCRYPTED_APNS_REF = makeFunctionReference<
  "mutation",
  SaveEncryptedApnsArgs,
  { configuredAt: number; defaultEnvironment: ApnsEnvironment }
>("pushCredentials:saveEncryptedApns") as unknown as FunctionReference<
  "mutation",
  "internal",
  SaveEncryptedApnsArgs,
  { configuredAt: number; defaultEnvironment: ApnsEnvironment }
>;

/**
 * Validates and encrypts a Firebase service account JSON for FCM HTTP v1 delivery (#311).
 * Never returns the uploaded secret or ciphertext.
 */
export const saveFcm = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    serviceAccountJson: v.string(),
  },
  permission: PERMISSION,
  handler: async (ctx, args): Promise<{ configured: true; configuredAt: number }> => {
    const credentials = await parseAndValidateFcmServiceAccountJson(args.serviceAccountJson);
    const encryptedCredentials = await encryptPushCredentialPayload(JSON.stringify(credentials), {
      workspaceId: args.workspaceId,
      kind: "fcm",
    });

    const saved = await ctx.runMutation(SAVE_ENCRYPTED_FCM_REF, {
      workspaceId: args.workspaceId,
      userId: ctx.user._id,
      encryptedCredentials,
    });

    return {
      configured: true,
      configuredAt: saved.configuredAt,
    };
  },
});

/**
 * Validates and encrypts an Apple APNs .p8 authentication key with Key ID, Team ID, and Bundle ID
 * for direct HTTP/2 APNs delivery (#311). Never returns the uploaded secret or ciphertext.
 */
export const saveApns = authAction({
  args: {
    workspaceId: v.id("workspaces"),
    keyId: v.string(),
    teamId: v.string(),
    bundleId: v.string(),
    privateKey: v.string(),
    defaultEnvironment: v.optional(apnsEnvironmentValidator),
  },
  permission: PERMISSION,
  handler: async (
    ctx,
    args
  ): Promise<{ configured: true; configuredAt: number; defaultEnvironment: ApnsEnvironment }> => {
    const { credentials, defaultEnvironment } = await parseAndValidateApnsCredentials({
      keyId: args.keyId,
      teamId: args.teamId,
      bundleId: args.bundleId,
      privateKey: args.privateKey,
      defaultEnvironment: args.defaultEnvironment,
    });

    const encryptedCredentials = await encryptPushCredentialPayload(JSON.stringify(credentials), {
      workspaceId: args.workspaceId,
      kind: "apns",
    });

    const saved = await ctx.runMutation(SAVE_ENCRYPTED_APNS_REF, {
      workspaceId: args.workspaceId,
      userId: ctx.user._id,
      encryptedCredentials,
      defaultEnvironment,
    });

    return {
      configured: true,
      configuredAt: saved.configuredAt,
      defaultEnvironment: saved.defaultEnvironment,
    };
  },
});
