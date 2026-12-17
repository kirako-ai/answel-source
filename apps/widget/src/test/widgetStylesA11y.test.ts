import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** The widget stylesheet as main.tsx injects it: styles.css with its @import lines inlined. */
function readWidgetStyles(): string {
  const dir = resolve(__dirname, "..");
  const index = readFileSync(resolve(dir, "styles.css"), "utf8");
  return index.replace(/@import "([^"]+)";/g, (_, path: string) =>
    readFileSync(resolve(dir, path), "utf8")
  );
}

const css = readWidgetStyles();

/** Body of the last `@media <query> { ... }` block, braces balanced. */
function lastMediaBlock(query: string): string {
  const start = css.lastIndexOf(`@media ${query} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let index = css.indexOf("{", start); index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    if (css[index] === "}" && --depth === 0) return css.slice(start, index + 1);
  }
  return "";
}

describe("widget styles, accessibility (#516)", () => {
  it("turns off every animation and transition when the visitor asks for reduced motion", () => {
    const block = lastMediaBlock("(prefers-reduced-motion: reduce)");
    expect(block).toMatch(/\*,\s*\*::before,\s*\*::after\s*\{/);
    expect(block).toContain("animation: none !important");
    expect(block).toContain("transition: none !important");
    // The global rule comes last, after every component's own animations
    expect(css.lastIndexOf("animation: none !important")).toBeGreaterThan(
      css.lastIndexOf("@keyframes")
    );
  });

  it("opens full screen below 480 px, with dvh and the safe areas", () => {
    const block = lastMediaBlock("(max-width: 480px)");
    expect(block).toContain(".answel-widget.answel-widget-open");
    expect(block).toContain("height: 100vh;");
    expect(block).toContain("height: 100dvh;");
    expect(block).toContain("border-radius: 0;");
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(block).toContain(`env(safe-area-inset-${side}`);
    }
  });

  it("keeps fields at 16 px on phones so that iOS does not zoom in", () => {
    const block = lastMediaBlock("(max-width: 480px), (pointer: coarse)");
    expect(block).toContain("font-size: 16px !important");
  });

  it("shows a single focus ring on redesigned fields and composers without double outlines", () => {
    expect(css).toMatch(
      /\.answel-field:focus-within,\s*\.answel-textarea:focus\s*\{\s*outline: 2px solid/
    );
    expect(css).toMatch(/\.answel-composer-row:focus-within\s*\{\s*outline: 2px solid/);
    expect(css).toMatch(/\.answel-ticket-composer:focus-within\s*\{\s*outline: 2px solid/);
    // Keep :focus-visible inside :where() so the floor stays truly zero-specificity and does not
    // override .answel-field-input { outline: none } to draw a second ring inside composite fields.
    expect(css).toMatch(/:where\(\s*a\[href\]:focus-visible,/);
    expect(css).not.toContain(".answel-home-search-input-wrapper");
    expect(css).not.toMatch(/\.answel-input:focus-visible/);
    expect(css).not.toMatch(/\.answel-email-input:focus-visible/);
    expect(css).not.toMatch(/\.answel-error\s*\{/);
  });
});
