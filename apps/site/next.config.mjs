import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  // Static export: the site is plain files (out/), served by any static host.
  output: "export",
  reactStrictMode: true,
  transpilePackages: ["@answel/web-shared"],
  // The API reference reads ../../docs/api/openapi.json, outside the app folder.
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
};

export default withMDX(config);
