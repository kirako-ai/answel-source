import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MIN_PRIMARY_FILL_CONTRAST,
  WIDGET_DARK_BG,
  WIDGET_DARK_MUTED_BG,
  WIDGET_DARK_TEXT,
  WIDGET_LIGHT_BG,
  WIDGET_LIGHT_MUTED_BG,
  WIDGET_LIGHT_TEXT,
  accessibleAccentOnBackground,
  computeHoverAccent,
  computePrimaryFill,
  computePrimaryHoverFill,
  computeWidgetThemeVariables,
  contrastRatioHex,
  readableTextOnColor,
} from "../utils/themeColors";

const STYLES_DIR = resolve(__dirname, "..");

/** The widget stylesheet as main.tsx injects it: styles.css with its @import lines inlined. */
function readWidgetStyles(): string {
  const index = readFileSync(resolve(STYLES_DIR, "styles.css"), "utf8");
  return index.replace(/@import "([^"]+)";/g, (_, path: string) =>
    readFileSync(resolve(STYLES_DIR, path), "utf8")
  );
}

/** Custom properties declared on `selector`, in source order (later declarations win). */
function declaredProperties(css: string, selector: string): Map<string, string> {
  const properties = new Map<string, string>();
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blocks = css.matchAll(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`, "g"));
  for (const [, body] of blocks) {
    for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
      properties.set(name, value.trim());
    }
  }
  return properties;
}

/** Resolves `var(--x)` aliases the way CSS does: against the properties of the same element. */
function resolveAliases(properties: Map<string, string>): Map<string, string> {
  const resolveName = (name: string): string | undefined => {
    const value = properties.get(name);
    const alias = value?.match(/^var\((--[\w-]+)\)$/);
    return alias ? resolveName(alias[1]) : value;
  };
  return new Map([...properties.keys()].map((name) => [name, resolveName(name) ?? ""]));
}

const PALETTE_CASES = [
  { name: "dark navy", primary: "#0f172a" },
  { name: "deep navy", primary: "#1e3a5f" },
  { name: "bright yellow", primary: "#facc15" },
  { name: "lemon yellow", primary: "#fde047" },
  { name: "brand cyan", primary: "#5ce1e6" },
  { name: "cyan 500", primary: "#06b6d4" },
  { name: "deep cyan", primary: "#077a82" },
  { name: "default purple", primary: "#792cd4" },
  { name: "pure white", primary: "#ffffff" },
  { name: "pure black", primary: "#000000" },
  { name: "mid gray", primary: "#9ca3af" },
  { name: "bright red", primary: "#ef4444" },
  { name: "bright green", primary: "#22c55e" },
] as const;

function normalizeTextHex(color: string): string {
  return color === "white" ? "#ffffff" : color;
}

describe("widget theme color derivation", () => {
  it.each(PALETTE_CASES)(
    "achieves WCAG AA contrast (>= 4.5:1) in light and dark modes for $name ($primary)",
    ({ primary }) => {
      const lightVars = computeWidgetThemeVariables(primary, primary, "light");
      const darkVars = computeWidgetThemeVariables(primary, primary, "dark");

      // Solid primary foreground (AI badge, primary buttons, user message bubbles)
      const onPrimaryHex = normalizeTextHex(lightVars["--answel-text-on-primary"]);
      expect(contrastRatioHex(onPrimaryHex, primary)).toBeGreaterThanOrEqual(4.5);

      // Light surfaces: agent bubble and chips (--answel-surface-2) and window (--answel-bg)
      const lightAccent = lightVars["--answel-primary-text-light"];
      const lightHover = lightVars["--answel-primary-text-hover-light"];
      expect(contrastRatioHex(lightAccent, WIDGET_LIGHT_MUTED_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatioHex(lightAccent, WIDGET_LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatioHex(lightHover, WIDGET_LIGHT_MUTED_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatioHex(lightHover, WIDGET_LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
      expect(lightHover).not.toBe(lightAccent);

      // Dark surfaces: agent bubble and chips (--answel-surface-2) and window (--answel-bg)
      const darkAccent = darkVars["--answel-primary-text-dark"];
      const darkHover = darkVars["--answel-primary-text-hover-dark"];
      expect(contrastRatioHex(darkAccent, WIDGET_DARK_MUTED_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatioHex(darkAccent, WIDGET_DARK_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatioHex(darkHover, WIDGET_DARK_MUTED_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatioHex(darkHover, WIDGET_DARK_BG)).toBeGreaterThanOrEqual(4.5);
      expect(darkHover).not.toBe(darkAccent);

      // Active theme tokens switch cleanly between light and dark
      expect(lightVars["--answel-primary-text"]).toBe(lightAccent);
      expect(lightVars["--answel-primary-text-hover"]).toBe(lightHover);
      expect(darkVars["--answel-primary-text"]).toBe(darkAccent);
      expect(darkVars["--answel-primary-text-hover"]).toBe(darkHover);
    }
  );

  it("keeps the exact brand color when it already meets WCAG AA contrast", () => {
    // Dark navy already has high contrast on light surfaces
    expect(accessibleAccentOnBackground("#0f172a", WIDGET_LIGHT_MUTED_BG)).toBe("#0f172a");
    // Bright yellow already has high contrast on dark surfaces
    expect(accessibleAccentOnBackground("#facc15", WIDGET_DARK_MUTED_BG)).toBe("#facc15");
    // Brand cyan already has high contrast on dark surfaces
    expect(accessibleAccentOnBackground("#5ce1e6", WIDGET_DARK_MUTED_BG)).toBe("#5ce1e6");
  });

  it("adjusts primary colors that fail contrast on light or dark surfaces", () => {
    // Bright yellow is darkened on light backgrounds
    const yellowOnLight = accessibleAccentOnBackground("#facc15", WIDGET_LIGHT_MUTED_BG);
    expect(yellowOnLight).not.toBe("#facc15");
    expect(contrastRatioHex(yellowOnLight, WIDGET_LIGHT_MUTED_BG)).toBeGreaterThanOrEqual(4.5);

    // Dark navy is lightened on dark backgrounds
    const navyOnDark = accessibleAccentOnBackground("#0f172a", WIDGET_DARK_MUTED_BG);
    expect(navyOnDark).not.toBe("#0f172a");
    expect(contrastRatioHex(navyOnDark, WIDGET_DARK_MUTED_BG)).toBeGreaterThanOrEqual(4.5);

    // Bright cyan is darkened on light backgrounds
    const cyanOnLight = accessibleAccentOnBackground("#5ce1e6", WIDGET_LIGHT_MUTED_BG);
    expect(cyanOnLight).not.toBe("#5ce1e6");
    expect(contrastRatioHex(cyanOnLight, WIDGET_LIGHT_MUTED_BG)).toBeGreaterThanOrEqual(4.5);
  });

  it("computes independent foregrounds when primaryColor and backgroundColor differ", () => {
    const vars = computeWidgetThemeVariables("#0f172a", "#facc15", "light");
    expect(vars["--answel-text-on-primary"]).toBe("white");
    expect(vars["--answel-text-on-background"]).toBe("#0a0a0a");
  });

  it("falls back safely for invalid color strings", () => {
    expect(readableTextOnColor("not-a-color")).toBe("white");
    expect(accessibleAccentOnBackground("not-a-color", WIDGET_LIGHT_MUTED_BG)).toBe(
      WIDGET_LIGHT_TEXT
    );
    expect(accessibleAccentOnBackground("not-a-color", WIDGET_DARK_MUTED_BG)).toBe(
      WIDGET_DARK_TEXT
    );
    expect(computeHoverAccent("not-a-color", WIDGET_LIGHT_MUTED_BG)).toBe(WIDGET_LIGHT_TEXT);
    expect(computePrimaryHoverFill("not-a-color")).toBe("not-a-color");
  });

  it("produces a distinct hover fill even for very dark primary colors", () => {
    expect(computePrimaryHoverFill("#0f172a")).not.toBe("#0f172a");
    expect(computePrimaryHoverFill("#facc15")).not.toBe("#facc15");
    expect(computePrimaryHoverFill("#5ce1e6")).not.toBe("#5ce1e6");
  });

  it.each(PALETTE_CASES)(
    "keeps the primary fill visible on the widget background and its text readable for $name ($primary)",
    ({ primary }) => {
      for (const [theme, background] of [
        ["light", WIDGET_LIGHT_BG],
        ["dark", WIDGET_DARK_BG],
      ] as const) {
        const vars = computeWidgetThemeVariables(primary, primary, theme);
        const fill = vars["--answel-primary-fill"];
        expect(contrastRatioHex(fill, background)).toBeGreaterThanOrEqual(
          MIN_PRIMARY_FILL_CONTRAST
        );
        const onFill = normalizeTextHex(vars["--answel-text-on-primary-fill"]);
        expect(contrastRatioHex(onFill, fill)).toBeGreaterThanOrEqual(4.5);
        expect(vars["--answel-primary-fill-hover"]).not.toBe(fill);
      }
    }
  );

  it("keeps the customer's color as the fill when it stands out from the background", () => {
    expect(computePrimaryFill("#2563eb", "light")).toBe("#2563eb");
    expect(computePrimaryFill("#2563eb", "dark")).toBe("#2563eb");
    expect(computePrimaryFill("#111317", "light")).toBe("#111317");
    expect(computePrimaryFill("#facc15", "dark")).toBe("#facc15");
  });

  it("falls back to the theme's text color when the customer's color is too close to the background", () => {
    // Graphite in dark theme, like the app's inverse button
    expect(computePrimaryFill("#111317", "dark")).toBe(WIDGET_DARK_TEXT);
    expect(computePrimaryFill("#0a0a0a", "dark")).toBe(WIDGET_DARK_TEXT);
    // Near-white in light theme
    expect(computePrimaryFill("#ffffff", "light")).toBe(WIDGET_LIGHT_TEXT);
    expect(computePrimaryFill("#fafafa", "light")).toBe(WIDGET_LIGHT_TEXT);

    const vars = computeWidgetThemeVariables("#111317", "#111317", "dark");
    expect(vars["--answel-primary-fill"]).toBe(WIDGET_DARK_TEXT);
    expect(vars["--answel-text-on-primary-fill"]).toBe("#0a0a0a");
    // The raw customer color stays available
    expect(vars["--answel-primary-color"]).toBe("#111317");
  });

  it("gives text-colored accents to a graphite in dark theme, like the mockup", () => {
    const dark = computeWidgetThemeVariables("#111317", "#111317", "dark");
    expect(dark["--answel-primary-text"]).toBe(WIDGET_DARK_TEXT);
    expect(dark["--answel-primary-text-dark"]).toBe(WIDGET_DARK_TEXT);
    // In light theme the graphite already reads well: links and badges keep it
    const light = computeWidgetThemeVariables("#111317", "#111317", "light");
    expect(light["--answel-primary-text"]).toBe("#111317");
    // Same for a near-white in light theme: the accent is the text color
    expect(
      computeWidgetThemeVariables("#fafafa", "#fafafa", "light")["--answel-primary-text"]
    ).toBe(WIDGET_LIGHT_TEXT);
  });

  it("keeps an invalid color as the fill", () => {
    expect(computePrimaryFill("not-a-color", "dark")).toBe("not-a-color");
  });

  it("keeps the contrast reference surfaces in sync with the widget's tokens", () => {
    const css = readWidgetStyles();
    // :root becomes :host; .answel-theme-dark sits below it and inherits what it doesn't set
    const light = resolveAliases(declaredProperties(css, ":root"));
    const dark = resolveAliases(
      new Map([...light, ...declaredProperties(css, ".answel-theme-dark")])
    );
    expect(light.get("--answel-bg")).toBe(WIDGET_LIGHT_BG);
    expect(light.get("--answel-surface-2")).toBe(WIDGET_LIGHT_MUTED_BG);
    expect(light.get("--answel-text")).toBe(WIDGET_LIGHT_TEXT);
    expect(dark.get("--answel-bg")).toBe(WIDGET_DARK_BG);
    expect(dark.get("--answel-surface-2")).toBe(WIDGET_DARK_MUTED_BG);
    expect(dark.get("--answel-text")).toBe(WIDGET_DARK_TEXT);
  });

  it("removes hard-coded violet AI badge and browser-blue link colors from widget styles", () => {
    const css = readWidgetStyles();
    expect(css).toContain(".answel-widget {");
    expect(css).not.toContain("#8b5cf6");
    expect(css).not.toContain("#6366f1");
    expect(css).not.toContain("#2563eb");
    expect(css).not.toContain("#1d4ed8");
    expect(css).not.toContain("rgba(121, 44, 212");
    expect(css).not.toContain("#6522b8");
  });
});
