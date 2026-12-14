// Copies the two pre-launch pages and the files they reference out of apps/site/out.
// Refuses to stage any other HTML page.

import { readdirSync, cpSync, mkdirSync, rmSync, readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PUBLIC_FILES, PAGES, classify } from "./allow.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const outDir = path.join(root, "apps/site/out");
const assetsDir = path.join(here, "assets");

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function pageSource(page) {
  const flat = path.join(outDir, `${page}.html`);
  const nested = path.join(outDir, page, "index.html");
  if (existsSync(flat)) return { from: flat, to: path.join(assetsDir, `${page}.html`) };
  if (existsSync(nested)) {
    return { from: nested, to: path.join(assetsDir, page, "index.html") };
  }
  throw new Error(`Missing static export for /${page} in ${outDir}`);
}

function localPath(value) {
  if (
    !value ||
    value.startsWith("#") ||
    value.startsWith("data:") ||
    value.startsWith("mailto:") ||
    value.startsWith("http:") ||
    value.startsWith("https:") ||
    value.startsWith("//")
  ) {
    return null;
  }
  if (!value.startsWith("/")) return null;
  return new URL(value, "https://answel.com").pathname;
}

function referencedPaths(html) {
  const paths = new Set();
  const attr = /(?:src|href)=["']([^"']+)["']/g;
  const srcset = /srcset=["']([^"']+)["']/g;
  for (const match of html.matchAll(attr)) {
    const pathname = localPath(match[1]);
    if (pathname) paths.add(pathname);
  }
  for (const match of html.matchAll(srcset)) {
    for (const part of match[1].split(",")) {
      const pathname = localPath(part.trim().split(/\s+/)[0]);
      if (pathname) paths.add(pathname);
    }
  }
  return paths;
}

if (!existsSync(outDir)) {
  throw new Error(`Site export not found at ${outDir}. Run pnpm build:site first.`);
}

rmSync(assetsDir, { recursive: true, force: true });
mkdirSync(assetsDir, { recursive: true });

const pages = PAGES.map(pageSource);
for (const page of pages) {
  mkdirSync(path.dirname(page.to), { recursive: true });
  cpSync(page.from, page.to);
}

for (const file of PUBLIC_FILES) {
  const from = path.join(outDir, file.slice(1));
  if (!existsSync(from)) throw new Error(`Missing public file ${file} in the site export`);
  const to = path.join(assetsDir, file.slice(1));
  mkdirSync(path.dirname(to), { recursive: true });
  cpSync(from, to);
}

const staticFrom = path.join(outDir, "_next/static");
if (!existsSync(staticFrom)) throw new Error("Missing _next/static in the site export");
cpSync(staticFrom, path.join(assetsDir, "_next/static"), {
  recursive: true,
  filter: (source) => {
    if (statSync(source).isDirectory()) return true;
    const lower = source.toLowerCase();
    return !lower.endsWith(".html") && !lower.endsWith(".map");
  },
});

const staged = walk(assetsDir);
const html = staged.filter((file) => file.toLowerCase().endsWith(".html"));
const expectedHtml = new Set(pages.map((page) => page.to));
for (const file of html) {
  if (!expectedHtml.has(file)) throw new Error(`Refusing to stage unexpected HTML: ${file}`);
}
if (html.length !== pages.length) {
  throw new Error(`Expected ${pages.length} HTML files, found ${html.length}`);
}

for (const file of staged) {
  const rel = path.relative(assetsDir, file).split(path.sep).join("/");
  const pathname = `/${rel}`;
  if (html.includes(file)) continue;
  if (classify(pathname) !== "asset") {
    throw new Error(`Staged file is not an allowed asset: ${pathname}`);
  }
}

for (const page of pages) {
  const htmlText = readFileSync(page.to, "utf8");
  for (const pathname of referencedPaths(htmlText)) {
    const kind = classify(pathname);
    if (kind === "page" || kind === "robots") continue;
    if (kind === "asset") {
      const assetFile = path.join(assetsDir, pathname.slice(1));
      if (!existsSync(assetFile)) throw new Error(`${path.basename(page.to)} references missing ${pathname}`);
      continue;
    }
    if (!pathname.includes(".")) continue;
    throw new Error(`${path.basename(page.to)} references ${pathname}, which the worker would not serve`);
  }
}

console.log(
  `Staged ${staged.length} files (${html.map((file) => path.relative(assetsDir, file)).join(", ")}).`
);
