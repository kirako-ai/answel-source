#!/usr/bin/env node
/**
 * Writes the environment variables of a CI preview Convex deployment to a .env file.
 *
 * A preview deployment starts empty: the e2e job sets these variables right after creating it.
 * The Convex Auth keys are generated fresh for each run, so no auth key is stored anywhere.
 *
 * Usage: TEST_ADMIN_SECRET=... node scripts/ci-preview-env.js <output-file>
 */
const crypto = require("node:crypto");
const fs = require("node:fs");

const outputPath = process.argv[2];
const testAdminSecret = process.env.TEST_ADMIN_SECRET;
if (!outputPath || !testAdminSecret) {
  console.error("Usage: TEST_ADMIN_SECRET=... node scripts/ci-preview-env.js <output-file>");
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

const lines = [
  "ALLOW_TEST_DATA=true",
  // Playwright serves the web app here (playwright.config.ts).
  "SITE_URL=http://localhost:3000",
  `TEST_ADMIN_SECRET="${testAdminSecret}"`,
  `JWT_PRIVATE_KEY="${jwtPrivateKey}"`,
  `JWKS='${jwks}'`,
];
fs.writeFileSync(outputPath, lines.join("\n") + "\n", { mode: 0o600 });
console.log(`Preview environment written: ${lines.map((line) => line.split("=")[0]).join(", ")}`);
