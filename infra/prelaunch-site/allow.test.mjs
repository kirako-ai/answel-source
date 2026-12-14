import assert from "node:assert/strict";
import test from "node:test";
import { classify, pageName } from "./allow.mjs";

test("serves the two store pages and their export variants", () => {
  for (const page of ["delete-account", "privacy"]) {
    assert.equal(classify(`/${page}`), "page");
    assert.equal(classify(`/${page}/`), "page");
    assert.equal(classify(`/${page}.html`), "page");
    assert.equal(classify(`/${page}/index`), "page");
    assert.equal(classify(`/${page}/index.html`), "page");
    assert.equal(pageName(`/${page}/index.html`), page);
  }
});

test("hides the rest of the site", () => {
  for (const path of [
    "/",
    "/index.html",
    "/pricing",
    "/pricing/",
    "/pricing.html",
    "/docs",
    "/docs/",
    "/docs/guides",
    "/features",
    "/compare",
    "/terms",
    "/sitemap.xml",
    "/llms.txt",
    "/delete-account.txt",
    "/Delete-account",
    "/privacy/other",
  ]) {
    assert.equal(classify(path), "deny", path);
  }
});

test("serves robots.txt and the assets the two pages load", () => {
  assert.equal(classify("/robots.txt"), "robots");
  assert.equal(classify("/favicon.ico"), "asset");
  assert.equal(classify("/favicon.svg"), "asset");
  assert.equal(classify("/apple-touch-icon.png"), "asset");
  assert.equal(classify("/logo-on-light.svg"), "asset");
  assert.equal(classify("/logo-on-dark.svg"), "asset");
  assert.equal(classify("/og.png"), "asset");
  assert.equal(classify("/_next/static/chunks/app/(home)/delete-account/page-abc.js"), "asset");
  assert.equal(classify("/_next/static/css/app.css"), "asset");
  assert.equal(classify("/_next/static/media/geist.woff2"), "asset");
});

test("rejects traversal and html hidden under the static prefix", () => {
  assert.equal(classify("/_next/static/../index.html"), "deny");
  assert.equal(classify("/_next/static/%2e%2e/index.html"), "deny");
  assert.equal(classify("/_next/static/chunks/../../privacy.html"), "deny");
  assert.equal(classify("/_next/static/"), "deny");
  assert.equal(classify("/_next/static/page.html"), "deny");
  assert.equal(classify("/delete-account/../../etc/passwd"), "deny");
  assert.equal(pageName("/pricing"), null);
});
