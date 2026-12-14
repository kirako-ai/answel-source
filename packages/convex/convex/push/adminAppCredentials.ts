"use node";

import type { ApnsEnvironment } from "../lib/pushProviders";
import { readErrorMessage } from "../utils/errors";
import {
  parseAndValidateApnsCredentials,
  parseAndValidateFcmServiceAccountJson,
  type ApnsCredentials,
  type FcmCredentials,
} from "./credentialsValidation";

/**
 * Push credentials of answel's own admin app (com.answel.app), read from deployment environment
 * variables. Unlike customer SDK apps, they are not stored per workspace.
 */
export const ADMIN_APP_PUSH_ENV = {
  fcmServiceAccountJson: "ANSWEL_APP_FCM_SERVICE_ACCOUNT_JSON",
  apnsKeyP8: "ANSWEL_APP_APNS_KEY_P8",
  apnsKeyId: "ANSWEL_APP_APNS_KEY_ID",
  apnsTeamId: "ANSWEL_APP_APNS_TEAM_ID",
  apnsBundleId: "ANSWEL_APP_APNS_BUNDLE_ID",
  apnsProduction: "ANSWEL_APP_APNS_PRODUCTION",
} as const;

export const ADMIN_APP_DEFAULT_BUNDLE_ID = "com.answel.app";

export type AdminAppCredentialsResult<T> =
  | { ok: true; credentials: T }
  | { ok: false; errorCode: "CredentialsNotConfigured" | "CredentialsInvalid"; error: string };

function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value : undefined;
}

export async function loadAdminAppFcmCredentials(): Promise<
  AdminAppCredentialsResult<FcmCredentials>
> {
  const rawJson = readEnv(ADMIN_APP_PUSH_ENV.fcmServiceAccountJson);
  if (!rawJson) {
    return {
      ok: false,
      errorCode: "CredentialsNotConfigured",
      error: `CredentialsNotConfigured: ${ADMIN_APP_PUSH_ENV.fcmServiceAccountJson} is not set`,
    };
  }
  try {
    return { ok: true, credentials: await parseAndValidateFcmServiceAccountJson(rawJson) };
  } catch (error) {
    // Validation messages describe the faulty field, never its value.
    return {
      ok: false,
      errorCode: "CredentialsInvalid",
      error: `CredentialsInvalid: ${ADMIN_APP_PUSH_ENV.fcmServiceAccountJson}: ${readErrorMessage(error, "invalid value")}`,
    };
  }
}

export async function loadAdminAppApnsCredentials(): Promise<
  AdminAppCredentialsResult<ApnsCredentials>
> {
  const privateKey = readEnv(ADMIN_APP_PUSH_ENV.apnsKeyP8);
  const keyId = readEnv(ADMIN_APP_PUSH_ENV.apnsKeyId);
  const teamId = readEnv(ADMIN_APP_PUSH_ENV.apnsTeamId);
  if (!privateKey || !keyId || !teamId) {
    const missing: string[] = [];
    if (!privateKey) missing.push(ADMIN_APP_PUSH_ENV.apnsKeyP8);
    if (!keyId) missing.push(ADMIN_APP_PUSH_ENV.apnsKeyId);
    if (!teamId) missing.push(ADMIN_APP_PUSH_ENV.apnsTeamId);
    return {
      ok: false,
      errorCode: "CredentialsNotConfigured",
      error: `CredentialsNotConfigured: ${missing.join(", ")} not set`,
    };
  }
  try {
    const { credentials } = await parseAndValidateApnsCredentials({
      privateKey,
      keyId,
      teamId,
      bundleId: readEnv(ADMIN_APP_PUSH_ENV.apnsBundleId) ?? ADMIN_APP_DEFAULT_BUNDLE_ID,
    });
    return { ok: true, credentials };
  } catch (error) {
    return {
      ok: false,
      errorCode: "CredentialsInvalid",
      error: `CredentialsInvalid: APNs admin app credentials: ${readErrorMessage(error, "invalid value")}`,
    };
  }
}

/**
 * APNs host used for admin app tokens registered without an environment:
 * production when `ANSWEL_APP_APNS_PRODUCTION` is "true", sandbox otherwise.
 */
export function getAdminAppApnsDefaultEnvironment(): ApnsEnvironment {
  return readEnv(ADMIN_APP_PUSH_ENV.apnsProduction)?.trim().toLowerCase() === "true"
    ? "production"
    : "sandbox";
}
