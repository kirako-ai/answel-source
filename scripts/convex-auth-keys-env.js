#!/usr/bin/env node
/**
 * Writes a fresh pair of Convex Auth signing keys (JWT_PRIVATE_KEY and JWKS) to a .env file,
 * for `convex env set --from-file`. Used by the production backend workflow
 * (.github/workflows/deploy-convex-prod.yml) so the private key never leaves GitHub Actions.
 *
 * Usage: node scripts/convex-auth-keys-env.js <output-file>
 */
const crypto = require("node:crypto");
const fs = require("node:fs");

const outputPath = process.argv[2];
if (!outputPath) {
  console.error("Usage: node scripts/convex-auth-keys-env.js <output-file>");
  process.exit(1);
}

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
// Same format as `npx @convex-dev/auth`: PEM with line breaks replaced by spaces.
const jwtPrivateKey = privateKey
  .export({ type: "pkcs8", format: "pem" })
  .trimEnd()
  .replace(/\n/g, " ");
const jwks = JSON.stringify({ keys: [{ use: "sig", ...publicKey.export({ format: "jwk" }) }] });

if (process.env.GITHUB_ACTIONS === "true") {
  console.log(`::add-mask::${jwtPrivateKey}`);
}

const lines = [`JWT_PRIVATE_KEY="${jwtPrivateKey}"`, `JWKS='${jwks}'`];
fs.writeFileSync(outputPath, lines.join("\n") + "\n", { mode: 0o600 });
console.log("Convex Auth keys written: JWT_PRIVATE_KEY, JWKS");
