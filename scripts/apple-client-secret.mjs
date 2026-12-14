#!/usr/bin/env node
// Generates the Sign in with Apple client secret (a JWT signed with the .p8 key)
// and stores it as AUTH_APPLE_SECRET on a Convex deployment, without printing it.
// Apple accepts at most 6 months of validity: run again before it expires.
//
// Usage: node scripts/apple-client-secret.mjs <path/to/AuthKey_XXXX.p8> <deployment>

import { createPrivateKey, sign } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const TEAM_ID = "393ZW5QCU6";
const KEY_ID = "2V9KDLN57X";
const CLIENT_ID = "com.answel.app.web"; // Services ID, also AUTH_APPLE_ID
const VALIDITY_SECONDS = 180 * 24 * 60 * 60; // under Apple's 6-month limit

const [keyPath, deployment] = process.argv.slice(2);
if (!keyPath || !deployment) {
  console.error("Usage: node scripts/apple-client-secret.mjs <AuthKey.p8> <deployment>");
  process.exit(1);
}

const base64url = (input) => Buffer.from(input).toString("base64url");

const now = Math.floor(Date.now() / 1000);
const header = { alg: "ES256", kid: KEY_ID };
const payload = {
  iss: TEAM_ID,
  iat: now,
  exp: now + VALIDITY_SECONDS,
  aud: "https://appleid.apple.com",
  sub: CLIENT_ID,
};
const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
const key = createPrivateKey(readFileSync(keyPath));
const signature = sign("sha256", Buffer.from(signingInput), { key, dsaEncoding: "ieee-p1363" });
const secret = `${signingInput}.${signature.toString("base64url")}`;

const convexDir = join(dirname(fileURLToPath(import.meta.url)), "..", "packages", "convex");
execFileSync(
  "npx",
  ["convex", "env", "set", "AUTH_APPLE_SECRET", secret, "--deployment", deployment],
  { cwd: convexDir, stdio: ["ignore", "ignore", "inherit"] }
);

const expiry = new Date((now + VALIDITY_SECONDS) * 1000).toISOString().slice(0, 10);
console.log(`AUTH_APPLE_SECRET set on ${deployment}. Expires on ${expiry}: run this script again before.`);
