import { defineConfig } from "tsup";

// Un seul paquet publié : @answel/sdk-core et @answel/types (privés, dans le monorepo)
// sont embarqués dans le build. Les dépendances et peerDependencies restent externes.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  outDir: "lib",
  clean: true,
  target: "es2020",
  platform: "neutral",
  mainFields: ["module", "main"],
  noExternal: [/^@answel\//],
  tsconfig: "tsconfig.tsup.json",
  dts: { resolve: [/^@answel\//] },
  esbuildOptions(options) {
    options.jsx = "automatic";
  },
});
