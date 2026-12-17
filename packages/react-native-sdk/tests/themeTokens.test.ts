import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { computeBrandColors, contrastRatio } from "../src/theme/contrast";
import { createAnswelTheme } from "../src/theme/theme";
import { NEUTRALS } from "../src/theme/tokens";

const SWATCHES = ["#111317", "#2563eb", "#059669", "#ea580c", "#7c3aed", "#facc15", "#ffffff"];

describe("brand colours on answel neutrals", () => {
  for (const isDark of [false, true]) {
    const n = isDark ? NEUTRALS.dark : NEUTRALS.light;
    for (const swatch of SWATCHES) {
      it(`${swatch} in ${isDark ? "dark" : "light"} theme stays readable`, () => {
        const { fill, onFill, accent } = computeBrandColors(swatch, isDark, n.bg, n.text);
        expect(contrastRatio(fill, n.bg)).toBeGreaterThanOrEqual(1.6);
        expect(contrastRatio(accent, n.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(onFill, fill)).toBeGreaterThanOrEqual(
          Math.min(contrastRatio("#ffffff", fill), contrastRatio("#0a0a0a", fill))
        );
      });
    }
  }

  it("replaces a graphite with the text colour in dark theme only", () => {
    expect(computeBrandColors("#111317", true, "#0a0a0a", "#ededed")).toMatchObject({
      fill: "#ededed",
      onFill: "#0a0a0a",
    });
    expect(computeBrandColors("#111317", false, "#ffffff", "#0a0a0a")).toMatchObject({
      fill: "#111317",
      onFill: "#ffffff",
    });
  });

  it("puts near-black text on a light yellow, and replaces it on a white background", () => {
    expect(computeBrandColors("#facc15", true, "#0a0a0a", "#ededed")).toMatchObject({
      fill: "#facc15",
      onFill: "#0a0a0a",
    });
    // Contrast with white under 1.6: the text colour takes over, as in the widget mock-up.
    expect(computeBrandColors("#facc15", false, "#ffffff", "#0a0a0a").fill).toBe("#0a0a0a");
  });

  it("falls back to the text colour for an invalid colour", () => {
    const theme = createAnswelTheme("not-a-colour", "#0a0a0a", false);
    expect(theme.primaryColor).toBe(NEUTRALS.light.text);
  });

  it("maps the neutrals of brand/tokens.css", () => {
    const light = createAnswelTheme("#2563eb", "#0a0a0a", false);
    expect(light).toMatchObject({
      surfaceColor: "#ffffff",
      cardColor: "#fafafa",
      mutedColor: "#f4f4f5",
      borderColor: "#e5e5e5",
      borderStrongColor: "#d4d4d4",
      textColor: "#0a0a0a",
      textMuted: "#6b6b6b",
    });
    const dark = createAnswelTheme("#2563eb", "#0a0a0a", true);
    expect(dark).toMatchObject({
      surfaceColor: "#0a0a0a",
      cardColor: "#111111",
      mutedColor: "#171717",
      borderColor: "#262626",
      textColor: "#ededed",
    });
  });
});

describe("SDK screens use the theme", () => {
  const componentsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../src/components");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry)) files.push(path);
    }
  };
  walk(componentsDir);

  it("has no hardcoded colour outside the theme module", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect({ file, colours: source.match(/["'`]#[0-9a-fA-F]{3,8}["'`]|rgba?\(/g) }).toEqual({
        file,
        colours: null,
      });
    }
  });

  it("has no emoji or text glyph used as an icon", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect({
        file,
        glyphs: source.match(/[\u2190-\u2BFF\u{1F000}-\u{1FFFF}]/gu),
      }).toEqual({ file, glyphs: null });
    }
  });
});
