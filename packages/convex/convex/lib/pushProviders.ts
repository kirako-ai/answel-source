import { v } from "convex/values";

export const pushProviderValidator = v.union(
  v.literal("expo"),
  v.literal("fcm"),
  v.literal("apns")
);

export type PushProvider = "expo" | "fcm" | "apns";

export const apnsEnvironmentValidator = v.union(v.literal("sandbox"), v.literal("production"));

export type ApnsEnvironment = "sandbox" | "production";

const EXPO_PUSH_TOKEN_PATTERN = /^Expo(nent)?PushToken\[.+\]$/;

/** Recognizes Expo push tokens (`ExponentPushToken[...]` or `ExpoPushToken[...]`). */
export function isExpoPushToken(token: string): boolean {
  return EXPO_PUSH_TOKEN_PATTERN.test(token);
}

/**
 * Infers the push provider for legacy tokens or older SDKs that did not send `provider`.
 * Expo tokens are recognized by their prefix; other tokens follow the device platform.
 */
export function inferPushProvider(token: string, platform: "ios" | "android"): PushProvider {
  if (isExpoPushToken(token)) {
    return "expo";
  }
  return platform === "ios" ? "apns" : "fcm";
}

/**
 * Resolves the provider for a stored token row, preferring the explicit `provider` column and
 * falling back to inference for rows not yet migrated.
 */
export function resolveStoredTokenProvider(row: {
  token: string;
  platform: "ios" | "android";
  provider?: PushProvider;
}): PushProvider {
  return row.provider ?? inferPushProvider(row.token, row.platform);
}
