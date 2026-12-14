"use node";

import http2 from "node:http2";
import { SignJWT, importPKCS8 } from "jose";
import type { ApnsEnvironment } from "../lib/pushProviders";
import type { ApnsCredentials, FcmCredentials } from "./credentialsValidation";

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const APNS_PRODUCTION_HOST = "https://api.push.apple.com";
const APNS_SANDBOX_HOST = "https://api.sandbox.push.apple.com";
const REQUEST_TIMEOUT_MS = 10_000;

const APNS_TOKEN_HEX_PATTERN = /^[0-9a-fA-F]{32,512}$/;
const FCM_RESERVED_DATA_KEYS = new Set(["from", "message_type", "collapse_key"]);
const FCM_INVALID_TOKEN_MESSAGE_PATTERN = /registration token|not a valid fcm/i;

export type NativePushPayload = {
  title?: string;
  body: string;
  data?: Record<string, unknown>;
  badge?: number;
  sound?: boolean;
  priority?: "default" | "normal" | "high";
};

export type NativeDeliveryTicket = {
  status: "ok" | "error";
  id?: string;
  error?: string;
  errorCode?: string;
  token: string;
  removeToken?: boolean;
  /** False when the error is workspace/provider configuration rather than a device failure. */
  recordFailure?: boolean;
};

/**
 * FCM HTTP v1 requires every value in `message.data` to be a string and forbids reserved keys
 * (`from`, `message_type`, `collapse_key`, or prefixes `google.` / `gcm.`).
 */
export function stringifyFcmData(
  data?: Record<string, unknown>
): Record<string, string> | undefined {
  if (!data) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) {
      continue;
    }
    const lowerKey = key.toLowerCase();
    if (
      FCM_RESERVED_DATA_KEYS.has(lowerKey) ||
      lowerKey.startsWith("google.") ||
      lowerKey.startsWith("gcm.")
    ) {
      continue;
    }
    if (typeof value === "string") {
      result[key] = value;
    } else if (typeof value === "number" || typeof value === "boolean") {
      result[key] = String(value);
    } else {
      result[key] = JSON.stringify(value);
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function buildFcmMessageBody(
  token: string,
  payload: NativePushPayload
): Record<string, unknown> {
  const stringData = stringifyFcmData(payload.data);
  const androidNotification = payload.sound !== false ? { sound: "default" } : undefined;
  return {
    message: {
      token,
      notification: {
        ...(payload.title ? { title: payload.title } : {}),
        body: payload.body,
      },
      ...(stringData ? { data: stringData } : {}),
      android: {
        priority: payload.priority === "normal" ? "NORMAL" : "HIGH",
        ...(androidNotification ? { notification: androidNotification } : {}),
      },
    },
  };
}

export async function mintGoogleAccessToken(credentials: FcmCredentials): Promise<string> {
  const privateKey = await importPKCS8(credentials.privateKey, "RS256");
  const nowSeconds = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: FCM_SCOPE })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(credentials.clientEmail)
    .setAudience(credentials.tokenUri)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + 3600)
    .sign(privateKey);

  const response = await fetch(credentials.tokenUri, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`FCM OAuth token exchange failed (${response.status}): ${errorText}`);
  }

  const body = (await response.json()) as { access_token?: unknown };
  if (typeof body.access_token !== "string" || body.access_token.length === 0) {
    throw new Error("FCM OAuth response missing access_token");
  }
  return body.access_token;
}

type FcmErrorResponse = {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{
      "@type"?: string;
      errorCode?: string;
    }>;
  };
};

function parseFcmError(
  status: number,
  rawBody: string
): { errorCode: string; message: string; removeToken: boolean; recordFailure: boolean } {
  let parsed: FcmErrorResponse | null = null;
  try {
    parsed = JSON.parse(rawBody) as FcmErrorResponse;
  } catch {
    parsed = null;
  }

  const errorObj = parsed?.error;
  const fcmDetail =
    errorObj?.details?.find(
      (detail) => detail["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError"
    ) ?? errorObj?.details?.find((detail) => typeof detail.errorCode === "string");

  const errorCode = fcmDetail?.errorCode ?? errorObj?.status ?? `HTTP_${status}`;
  const message = errorObj?.message ?? (rawBody.trim() || `FCM error ${status}`);

  const isUnregistered = errorCode === "UNREGISTERED" || (status === 404 && errorObj?.status === "NOT_FOUND");
  const isInvalidRegistrationToken =
    errorCode === "INVALID_ARGUMENT" && FCM_INVALID_TOKEN_MESSAGE_PATTERN.test(message);
  const removeToken = isUnregistered || isInvalidRegistrationToken;
  const isAuthConfigError =
    status === 401 || errorCode === "THIRD_PARTY_AUTH_ERROR" || errorCode === "UNAUTHENTICATED";

  return {
    errorCode,
    message,
    removeToken,
    recordFailure: !isAuthConfigError,
  };
}

export async function sendFcmBatch(
  credentials: FcmCredentials,
  tokens: string[],
  payload: NativePushPayload
): Promise<NativeDeliveryTicket[]> {
  if (tokens.length === 0) {
    return [];
  }

  let accessToken: string;
  try {
    accessToken = await mintGoogleAccessToken(credentials);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return tokens.map((token) => ({
      status: "error",
      errorCode: "FcmAuthError",
      error: `FcmAuthError: ${message}`,
      token,
      removeToken: false,
      recordFailure: false,
    }));
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${credentials.projectId}/messages:send`;

  return await Promise.all(
    tokens.map(async (token): Promise<NativeDeliveryTicket> => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(buildFcmMessageBody(token, payload)),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        const rawText = await response.text();
        if (response.ok) {
          let messageName: string | undefined;
          try {
            const parsed = JSON.parse(rawText) as { name?: unknown };
            if (typeof parsed.name === "string") {
              messageName = parsed.name;
            }
          } catch {
            messageName = undefined;
          }
          return {
            status: "ok",
            id: messageName,
            token,
          };
        }

        const parsedError = parseFcmError(response.status, rawText);
        return {
          status: "error",
          errorCode: parsedError.errorCode,
          error: `${parsedError.errorCode}: ${parsedError.message}`,
          token,
          removeToken: parsedError.removeToken,
          recordFailure: parsedError.recordFailure,
        };
      } catch (error) {
        return {
          status: "error",
          errorCode: "FcmNetworkError",
          error: `FcmNetworkError: ${error instanceof Error ? error.message : String(error)}`,
          token,
          removeToken: false,
          recordFailure: true,
        };
      }
    })
  );
}

/**
 * Builds the APNs JSON payload with `aps` and top-level custom keys (`conversationId`, `ticketId`,
 * `carouselId`, `type`) matching what the native iOS SDK's `AnswelPushRoute` reads.
 */
export function buildApnsPayload(payload: NativePushPayload): Record<string, unknown> {
  const alert = payload.title
    ? { title: payload.title, body: payload.body }
    : { body: payload.body };
  const aps: Record<string, unknown> = {
    alert,
    ...(payload.sound !== false ? { sound: "default" } : {}),
    ...(payload.badge !== undefined ? { badge: payload.badge } : {}),
  };

  const result: Record<string, unknown> = {};
  if (payload.data) {
    for (const [key, value] of Object.entries(payload.data)) {
      if (key !== "aps" && value !== undefined) {
        result[key] = value;
      }
    }
  }
  result.aps = aps;
  return result;
}

export async function mintApnsProviderJwt(credentials: ApnsCredentials): Promise<string> {
  const privateKey = await importPKCS8(credentials.privateKey, "ES256");
  const nowSeconds = Math.floor(Date.now() / 1000);
  // Apple APNs expects alg=ES256, kid=keyId in the header and iss=teamId, iat in the claims.
  return await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: credentials.keyId })
    .setIssuer(credentials.teamId)
    .setIssuedAt(nowSeconds)
    .sign(privateKey);
}

function sendSingleApnsRequest(
  session: http2.ClientHttp2Session,
  params: {
    token: string;
    jwt: string;
    bundleId: string;
    priority: "5" | "10";
    bodyString: string;
  }
): Promise<NativeDeliveryTicket> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ticket: NativeDeliveryTicket) => {
      if (!settled) {
        settled = true;
        resolve(ticket);
      }
    };

    let req: http2.ClientHttp2Stream;
    try {
      req = session.request({
        ":method": "POST",
        ":path": `/3/device/${params.token}`,
        authorization: `bearer ${params.jwt}`,
        "apns-topic": params.bundleId,
        "apns-push-type": "alert",
        "apns-priority": params.priority,
        "content-type": "application/json",
      });
    } catch (error) {
      finish({
        status: "error",
        errorCode: "ApnsConnectionError",
        error: `ApnsConnectionError: ${error instanceof Error ? error.message : String(error)}`,
        token: params.token,
        removeToken: false,
        recordFailure: true,
      });
      return;
    }

    let statusCode = 0;
    let apnsId: string | undefined;
    let rawBody = "";

    req.setEncoding("utf8");
    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.close(http2.constants.NGHTTP2_CANCEL);
      finish({
        status: "error",
        errorCode: "ApnsTimeout",
        error: "ApnsTimeout: Request timed out",
        token: params.token,
        removeToken: false,
        recordFailure: true,
      });
    });

    req.on("response", (headers) => {
      const rawStatus = headers[":status"];
      statusCode = typeof rawStatus === "number" ? rawStatus : Number(rawStatus ?? 0);
      const rawApnsId = headers["apns-id"];
      apnsId = typeof rawApnsId === "string" ? rawApnsId : undefined;
    });

    req.on("data", (chunk: string | Buffer) => {
      rawBody += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    });

    req.on("error", (error: Error) => {
      finish({
        status: "error",
        errorCode: "ApnsStreamError",
        error: `ApnsStreamError: ${error.message}`,
        token: params.token,
        removeToken: false,
        recordFailure: true,
      });
    });

    req.on("end", () => {
      if (statusCode >= 200 && statusCode < 300) {
        finish({
          status: "ok",
          id: apnsId,
          token: params.token,
        });
        return;
      }

      let reason: string | undefined;
      try {
        const parsed = JSON.parse(rawBody) as { reason?: unknown };
        if (typeof parsed.reason === "string" && parsed.reason.length > 0) {
          reason = parsed.reason;
        }
      } catch {
        reason = undefined;
      }

      const errorCode = reason ?? `HTTP_${statusCode || 0}`;
      const isUnregistered = statusCode === 410 || reason === "Unregistered";
      const isBadDeviceToken = statusCode === 400 && reason === "BadDeviceToken";
      const removeToken = isUnregistered || isBadDeviceToken;
      const isProviderConfigError =
        reason === "InvalidProviderToken" ||
        reason === "ExpiredProviderToken" ||
        reason === "DeviceTokenNotForTopic" ||
        reason === "TopicDisallowed";

      finish({
        status: "error",
        errorCode,
        error: `${errorCode}: APNs responded with HTTP ${statusCode}`,
        token: params.token,
        removeToken,
        recordFailure: !isProviderConfigError,
      });
    });

    req.end(params.bodyString);
  });
}

export async function sendApnsBatch(
  credentials: ApnsCredentials,
  targets: Array<{ token: string; environment: ApnsEnvironment }>,
  payload: NativePushPayload
): Promise<NativeDeliveryTicket[]> {
  if (targets.length === 0) {
    return [];
  }

  let jwt: string;
  try {
    jwt = await mintApnsProviderJwt(credentials);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return targets.map((target) => ({
      status: "error",
      errorCode: "ApnsAuthError",
      error: `ApnsAuthError: ${message}`,
      token: target.token,
      removeToken: false,
      recordFailure: false,
    }));
  }

  const priority: "5" | "10" = payload.priority === "normal" ? "5" : "10";
  const bodyString = JSON.stringify(buildApnsPayload(payload));

  const validByEnv: Record<ApnsEnvironment, Array<{ index: number; token: string }>> = {
    production: [],
    sandbox: [],
  };
  const results: Array<NativeDeliveryTicket | undefined> = new Array(targets.length);

  targets.forEach((target, index) => {
    if (!APNS_TOKEN_HEX_PATTERN.test(target.token)) {
      results[index] = {
        status: "error",
        errorCode: "BadDeviceToken",
        error: "BadDeviceToken: Malformed APNs device token",
        token: target.token,
        removeToken: true,
        recordFailure: true,
      };
      return;
    }
    validByEnv[target.environment].push({ index, token: target.token });
  });

  for (const environment of ["production", "sandbox"] as const) {
    const group = validByEnv[environment];
    if (group.length === 0) {
      continue;
    }

    const host = environment === "sandbox" ? APNS_SANDBOX_HOST : APNS_PRODUCTION_HOST;
    let session: http2.ClientHttp2Session | null = null;
    try {
      session = http2.connect(host);
      let sessionError: Error | null = null;
      session.on("error", (err) => {
        sessionError = err instanceof Error ? err : new Error(String(err));
      });

      const tickets = await Promise.all(
        group.map(async (item) => {
          if (sessionError) {
            return {
              status: "error" as const,
              errorCode: "ApnsConnectionError",
              error: `ApnsConnectionError: ${sessionError.message}`,
              token: item.token,
              removeToken: false,
              recordFailure: true,
            };
          }
          return await sendSingleApnsRequest(session!, {
            token: item.token,
            jwt,
            bundleId: credentials.bundleId,
            priority,
            bodyString,
          });
        })
      );

      group.forEach((item, groupIndex) => {
        results[item.index] = tickets[groupIndex];
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      group.forEach((item) => {
        results[item.index] = {
          status: "error",
          errorCode: "ApnsConnectionError",
          error: `ApnsConnectionError: ${message}`,
          token: item.token,
          removeToken: false,
          recordFailure: true,
        };
      });
    } finally {
      if (session && !session.closed) {
        try {
          session.close();
        } catch {
          // Ignore close errors during teardown.
        }
      }
    }
  }

  return results.map(
    (ticket, index) =>
      ticket ?? {
        status: "error",
        errorCode: "ApnsUnknownError",
        error: "ApnsUnknownError: Missing APNs delivery ticket",
        token: targets[index].token,
        removeToken: false,
        recordFailure: true,
      }
  );
}
