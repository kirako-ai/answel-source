const path = require("node:path");

/** @type {import('next').NextConfig} */
const SCRIPT_SRC_DIRECTIVE =
  process.env.NODE_ENV === "production"
    ? "script-src 'self' 'unsafe-inline' https:"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:";

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  SCRIPT_SRC_DIRECTIVE,
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss:",
].join("; ");

const SECURITY_HEADERS = [
  {
    key: "Content-Security-Policy",
    value: CONTENT_SECURITY_POLICY,
  },
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains; preload",
  },
];

// The production image (apps/web/Dockerfile) sets NEXT_OUTPUT_STANDALONE=true to get a
// self-contained server in .next/standalone. Other builds (CI, e2e, local) keep the default
// output so `next start` keeps working unchanged.
const STANDALONE_OUTPUT = process.env.NEXT_OUTPUT_STANDALONE === "true";

const nextConfig = {
  ...(STANDALONE_OUTPUT
    ? {
        output: "standalone",
        // Monorepo root, so the standalone trace includes the workspace packages.
        outputFileTracingRoot: path.join(__dirname, "../.."),
      }
    : {}),
  transpilePackages: ["@answel/ui", "@answel/web-shared"],
  experimental: {
    // Reduce memory usage during webpack compilation
    webpackMemoryOptimizations: true,
  },
  async redirects() {
    return [
      {
        source: "/visitors",
        destination: "/contacts",
        permanent: true,
      },
      {
        source: "/visitors/:id",
        destination: "/contacts/:id",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

module.exports = nextConfig;
