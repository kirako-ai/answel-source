"use node";

import { createPrivateKey } from "node:crypto";
import { importPKCS8 } from "jose";
import { createError } from "../utils/errors";
import type { ApnsEnvironment } from "../lib/pushProviders";

export const GOOGLE_OAUTH_TOKEN_URI = "https://oauth2.googleapis.com/token";
const ALLOWED_GOOGLE_TOKEN_URIS = new Set([
  GOOGLE_OAUTH_TOKEN_URI,
  "https://accounts.google.com/o/oauth2/token",
]);

const FIREBASE_PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,127}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const APPLE_ID_PATTERN = /^[A-Za-z0-9]{10}$/;
const BUNDLE_ID_PATTERN = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export type FcmCredentials = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
};

export type ApnsCredentials = {
  keyId: string;
  teamId: string;
  bundleId: string;
  privateKey: string;
};

function normalizePem(raw: string): string {
  return raw.replace(/\r\n/g, "\n").replace(/\\n/g, "\n").trim();
}

export async function parseAndValidateFcmServiceAccountJson(
  rawJson: string
): Promise<FcmCredentials> {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    throw createError("INVALID_INPUT", "Firebase service account JSON is required.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw createError("INVALID_INPUT", "Firebase service account must be valid JSON.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw createError("INVALID_INPUT", "Firebase service account must be a JSON object.");
  }

  const record = parsed as Record<string, unknown>;
  if (record.type !== undefined && record.type !== "service_account") {
    throw createError(
      "INVALID_INPUT",
      'Firebase service account JSON must have type "service_account".'
    );
  }

  const projectId = typeof record.project_id === "string" ? record.project_id.trim() : "";
  if (!FIREBASE_PROJECT_ID_PATTERN.test(projectId)) {
    throw createError("INVALID_INPUT", "Firebase service account JSON has an invalid project_id.");
  }

  const clientEmail = typeof record.client_email === "string" ? record.client_email.trim() : "";
  if (!EMAIL_PATTERN.test(clientEmail)) {
    throw createError("INVALID_INPUT", "Firebase service account JSON has an invalid client_email.");
  }

  const rawPrivateKey = typeof record.private_key === "string" ? record.private_key : "";
  const privateKey = normalizePem(rawPrivateKey);
  if (!privateKey) {
    throw createError("INVALID_INPUT", "Firebase service account JSON is missing private_key.");
  }

  const tokenUriRaw =
    typeof record.token_uri === "string" && record.token_uri.trim().length > 0
      ? record.token_uri.trim()
      : GOOGLE_OAUTH_TOKEN_URI;
  if (!ALLOWED_GOOGLE_TOKEN_URIS.has(tokenUriRaw)) {
    throw createError(
      "INVALID_INPUT",
      "Firebase service account token_uri must be Google's OAuth 2.0 token endpoint."
    );
  }

  try {
    const keyObject = createPrivateKey(privateKey);
    if (keyObject.asymmetricKeyType !== "rsa") {
      throw new Error("Expected RSA key");
    }
    await importPKCS8(privateKey, "RS256");
  } catch {
    throw createError(
      "INVALID_INPUT",
      "Firebase service account private_key is not a valid RSA PKCS#8 PEM key."
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey,
    tokenUri: tokenUriRaw,
  };
}

export async function parseAndValidateApnsCredentials(input: {
  keyId: string;
  teamId: string;
  bundleId: string;
  privateKey: string;
  defaultEnvironment?: ApnsEnvironment;
}): Promise<{ credentials: ApnsCredentials; defaultEnvironment: ApnsEnvironment }> {
  const keyId = input.keyId.trim().toUpperCase();
  if (!APPLE_ID_PATTERN.test(keyId)) {
    throw createError("INVALID_INPUT", "APNs Key ID must be 10 alphanumeric characters.");
  }

  const teamId = input.teamId.trim().toUpperCase();
  if (!APPLE_ID_PATTERN.test(teamId)) {
    throw createError("INVALID_INPUT", "Apple Team ID must be 10 alphanumeric characters.");
  }

  const bundleId = input.bundleId.trim();
  if (bundleId.length === 0 || bundleId.length > 255 || !BUNDLE_ID_PATTERN.test(bundleId)) {
    throw createError(
      "INVALID_INPUT",
      "Bundle ID must be a valid reverse-DNS identifier (for example, com.example.app)."
    );
  }

  const privateKey = normalizePem(input.privateKey);
  if (!privateKey) {
    throw createError("INVALID_INPUT", "APNs .p8 private key is required.");
  }

  try {
    const keyObject = createPrivateKey(privateKey);
    if (
      keyObject.asymmetricKeyType !== "ec" ||
      keyObject.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    ) {
      throw new Error("Expected P-256 EC key");
    }
    await importPKCS8(privateKey, "ES256");
  } catch {
    throw createError(
      "INVALID_INPUT",
      "APNs private key must be a valid P-256 (.p8) PKCS#8 PEM key."
    );
  }

  return {
    credentials: {
      keyId,
      teamId,
      bundleId,
      privateKey,
    },
    defaultEnvironment: input.defaultEnvironment ?? "production",
  };
}
