"use node";

import { makeFunctionReference, type FunctionReference } from "convex/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { decryptPushCredentialPayload } from "./lib/pushCrypto";
import { apnsEnvironmentValidator, type ApnsEnvironment } from "./lib/pushProviders";
import {
  getAdminAppApnsDefaultEnvironment,
  loadAdminAppApnsCredentials,
  loadAdminAppFcmCredentials,
} from "./push/adminAppCredentials";
import type { ApnsCredentials, FcmCredentials } from "./push/credentialsValidation";
import { sendApnsBatch, sendFcmBatch, type NativeDeliveryTicket } from "./push/nativeTransport";
import { jsonRecordValidator } from "./validators";

type EncryptedWorkspaceCredentials = {
  fcmEncryptedCredentials: string | null;
  apnsEncryptedCredentials: string | null;
  apnsDefaultEnvironment: ApnsEnvironment;
} | null;

const GET_ENCRYPTED_FOR_WORKSPACE_REF = makeFunctionReference<
  "query",
  { workspaceId: Id<"workspaces"> },
  EncryptedWorkspaceCredentials
>("pushCredentials:getEncryptedForWorkspace") as unknown as FunctionReference<
  "query",
  "internal",
  { workspaceId: Id<"workspaces"> },
  EncryptedWorkspaceCredentials
>;

const nativeTargetsValidator = v.array(
  v.object({
    token: v.string(),
    provider: v.union(v.literal("fcm"), v.literal("apns")),
    apnsEnvironment: v.optional(apnsEnvironmentValidator),
  })
);

const nativePayloadArgs = {
  title: v.optional(v.string()),
  body: v.string(),
  data: v.optional(jsonRecordValidator),
  badge: v.optional(v.number()),
  sound: v.optional(v.boolean()),
  priority: v.optional(v.union(v.literal("default"), v.literal("normal"), v.literal("high"))),
};

function configurationErrorTickets(
  tokens: string[],
  errorCode: string,
  error: string
): NativeDeliveryTicket[] {
  return tokens.map((token) => ({
    status: "error",
    errorCode,
    error,
    token,
    removeToken: false,
    recordFailure: false,
  }));
}

export const sendNativePush = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    targets: nativeTargetsValidator,
    ...nativePayloadArgs,
  },
  handler: async (ctx, args): Promise<{ tickets: NativeDeliveryTicket[] }> => {
    if (args.targets.length === 0) {
      return { tickets: [] };
    }

    const stored = await ctx.runQuery(GET_ENCRYPTED_FOR_WORKSPACE_REF, {
      workspaceId: args.workspaceId,
    });

    const fcmTargets = args.targets.filter((target) => target.provider === "fcm");
    const apnsTargets = args.targets.filter((target) => target.provider === "apns");
    const payload = {
      title: args.title,
      body: args.body,
      data: args.data,
      badge: args.badge,
      sound: args.sound,
      priority: args.priority,
    };

    const tickets: NativeDeliveryTicket[] = [];

    if (fcmTargets.length > 0) {
      if (!stored?.fcmEncryptedCredentials) {
        for (const target of fcmTargets) {
          tickets.push({
            status: "error",
            errorCode: "CredentialsNotConfigured",
            error:
              "CredentialsNotConfigured: FCM credentials are not configured for this workspace",
            token: target.token,
            removeToken: false,
            recordFailure: false,
          });
        }
      } else {
        let fcmCredentials: FcmCredentials | null = null;
        let decryptError: string | null = null;
        try {
          const plaintext = await decryptPushCredentialPayload(stored.fcmEncryptedCredentials, {
            workspaceId: args.workspaceId,
            kind: "fcm",
          });
          fcmCredentials = JSON.parse(plaintext) as FcmCredentials;
        } catch (error) {
          decryptError = error instanceof Error ? error.message : String(error);
        }

        if (!fcmCredentials) {
          console.error("[Push] Failed to decrypt FCM credentials for workspace", args.workspaceId);
          for (const target of fcmTargets) {
            tickets.push({
              status: "error",
              errorCode: "CredentialsDecryptError",
              error: `CredentialsDecryptError: ${decryptError ?? "Unable to decrypt FCM credentials"}`,
              token: target.token,
              removeToken: false,
              recordFailure: false,
            });
          }
        } else {
          const fcmTickets = await sendFcmBatch(
            fcmCredentials,
            fcmTargets.map((target) => target.token),
            payload
          );
          tickets.push(...fcmTickets);
        }
      }
    }

    if (apnsTargets.length > 0) {
      if (!stored?.apnsEncryptedCredentials) {
        for (const target of apnsTargets) {
          tickets.push({
            status: "error",
            errorCode: "CredentialsNotConfigured",
            error:
              "CredentialsNotConfigured: APNs credentials are not configured for this workspace",
            token: target.token,
            removeToken: false,
            recordFailure: false,
          });
        }
      } else {
        let apnsCredentials: ApnsCredentials | null = null;
        let decryptError: string | null = null;
        try {
          const plaintext = await decryptPushCredentialPayload(stored.apnsEncryptedCredentials, {
            workspaceId: args.workspaceId,
            kind: "apns",
          });
          apnsCredentials = JSON.parse(plaintext) as ApnsCredentials;
        } catch (error) {
          decryptError = error instanceof Error ? error.message : String(error);
        }

        if (!apnsCredentials) {
          console.error(
            "[Push] Failed to decrypt APNs credentials for workspace",
            args.workspaceId
          );
          for (const target of apnsTargets) {
            tickets.push({
              status: "error",
              errorCode: "CredentialsDecryptError",
              error: `CredentialsDecryptError: ${decryptError ?? "Unable to decrypt APNs credentials"}`,
              token: target.token,
              removeToken: false,
              recordFailure: false,
            });
          }
        } else {
          const defaultEnvironment = stored.apnsDefaultEnvironment ?? "production";
          const apnsTickets = await sendApnsBatch(
            apnsCredentials,
            apnsTargets.map((target) => ({
              token: target.token,
              environment: target.apnsEnvironment ?? defaultEnvironment,
            })),
            payload
          );
          tickets.push(...apnsTickets);
        }
      }
    }

    return { tickets };
  },
});

/**
 * Sends to tokens of answel's own admin app (`pushTokens`), with answel's FCM and APNs
 * credentials from deployment environment variables instead of a workspace's credentials.
 * Missing or invalid credentials fail closed: the tokens get a configuration error ticket and
 * are kept, and other sends are not affected.
 */
export const sendAdminAppPush = internalAction({
  args: {
    targets: nativeTargetsValidator,
    ...nativePayloadArgs,
  },
  handler: async (_ctx, args): Promise<{ tickets: NativeDeliveryTicket[] }> => {
    const fcmTargets = args.targets.filter((target) => target.provider === "fcm");
    const apnsTargets = args.targets.filter((target) => target.provider === "apns");
    const payload = {
      title: args.title,
      body: args.body,
      data: args.data,
      badge: args.badge,
      sound: args.sound,
      priority: args.priority,
    };

    const tickets: NativeDeliveryTicket[] = [];

    if (fcmTargets.length > 0) {
      const fcm = await loadAdminAppFcmCredentials();
      if (!fcm.ok) {
        console.error(`[Push] Admin app FCM push not sent: ${fcm.error}`);
        tickets.push(
          ...configurationErrorTickets(
            fcmTargets.map((target) => target.token),
            fcm.errorCode,
            fcm.error
          )
        );
      } else {
        tickets.push(
          ...(await sendFcmBatch(
            fcm.credentials,
            fcmTargets.map((target) => target.token),
            payload
          ))
        );
      }
    }

    if (apnsTargets.length > 0) {
      const apns = await loadAdminAppApnsCredentials();
      if (!apns.ok) {
        console.error(`[Push] Admin app APNs push not sent: ${apns.error}`);
        tickets.push(
          ...configurationErrorTickets(
            apnsTargets.map((target) => target.token),
            apns.errorCode,
            apns.error
          )
        );
      } else {
        const defaultEnvironment = getAdminAppApnsDefaultEnvironment();
        tickets.push(
          ...(await sendApnsBatch(
            apns.credentials,
            apnsTargets.map((target) => ({
              token: target.token,
              environment: target.apnsEnvironment ?? defaultEnvironment,
            })),
            payload
          ))
        );
      }
    }

    return { tickets };
  },
});
