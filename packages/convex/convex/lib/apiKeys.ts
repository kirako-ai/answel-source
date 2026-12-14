// Workspace API keys (#32): format, fingerprint and parsing. No database access here.
//
// A key is `ans_live_` followed by 40 random base62 characters (about 238 bits). Only its
// SHA-256 fingerprint is stored: a slow password hash brings nothing for a random secret of
// this entropy, and SHA-256 keeps the lookup by index cheap on every API request.
//
// Test deployments (answel-test, previews: `ALLOW_TEST_DATA=true`, which the production deploy
// refuses) issue `ans_test_` keys instead, and only they accept them (decision of 2026-12-13).

import type { Id } from "../_generated/dataModel";

export const API_KEY_LIVE_PREFIX = "ans_live_";
export const API_KEY_TEST_PREFIX = "ans_test_";
const SECRET_LENGTH = 40;
// Characters of the secret kept in the displayable prefix, to recognize a key in the list
const DISPLAY_SECRET_CHARS = 4;
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const LIVE_KEY_PATTERN = new RegExp(`^${API_KEY_LIVE_PREFIX}[0-9A-Za-z]{${SECRET_LENGTH}}$`);
const TEST_KEY_PATTERN = new RegExp(`^${API_KEY_TEST_PREFIX}[0-9A-Za-z]{${SECRET_LENGTH}}$`);

export type ApiKeyScope = "read" | "read_write";

/**
 * What a valid key gives access to, as returned by the authentication. An OAuth access token
 * of the MCP server (#270) authenticates to the same shape: `keyId` is then its authorization,
 * a row of `apiKeys` of kind "oauth", and `scope` what the person who granted it may still give.
 */
export type ApiKeyAuth = {
  keyId: Id<"apiKeys">;
  keyName: string;
  workspaceId: Id<"workspaces">;
  workspaceName: string;
  scope: ApiKeyScope;
};

/** A test deployment: the production deploy refuses to run with `ALLOW_TEST_DATA` set. */
export function isTestDeployment(): boolean {
  return process.env.ALLOW_TEST_DATA === "true";
}

function keyPrefixForDeployment(): string {
  return isTestDeployment() ? API_KEY_TEST_PREFIX : API_KEY_LIVE_PREFIX;
}

/** Random base62 string. Rejection sampling keeps every character equally likely. */
export function randomBase62(length: number): string {
  let out = "";
  while (out.length < length) {
    const bytes = new Uint8Array(length * 2);
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      // 248 = 62 * 4: values above would favour the first characters of the alphabet
      if (byte < 248) {
        out += BASE62[byte % 62];
        if (out.length === length) break;
      }
    }
  }
  return out;
}

/**
 * A new key and its displayable prefix: `ans_live_` in production, `ans_test_` on a test
 * deployment. Call it from an action: real randomness.
 */
export function generateApiKey(): { key: string; prefix: string } {
  const secret = randomBase62(SECRET_LENGTH);
  const keyPrefix = keyPrefixForDeployment();
  return {
    key: `${keyPrefix}${secret}`,
    prefix: `${keyPrefix}${secret.slice(0, DISPLAY_SECRET_CHARS)}`,
  };
}

/**
 * True when the text has the shape of a key this deployment accepts: a live key, or a test key
 * on a test deployment only. Checked before any hashing or lookup.
 */
export function isWellFormedApiKey(value: string): boolean {
  return LIVE_KEY_PATTERN.test(value) || (isTestDeployment() && TEST_KEY_PATTERN.test(value));
}

/** SHA-256 fingerprint of a key, in lowercase hexadecimal. */
export async function hashApiKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Constant-time comparison of two fingerprints. */
export function hashesMatch(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let difference = a.length ^ b.length;
  for (let index = 0; index < b.length; index += 1) {
    difference |= (a[index] ?? 0) ^ b[index];
  }
  return difference === 0;
}

/** The key sent as `Authorization: Bearer <key>`, or null. */
export function readBearerKey(headers: Headers): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(headers.get("authorization") ?? "");
  return match ? match[1] : null;
}

/** Whether a key's scope allows a request that writes. */
export function scopeAllowsWrite(scope: ApiKeyScope): boolean {
  return scope === "read_write";
}
