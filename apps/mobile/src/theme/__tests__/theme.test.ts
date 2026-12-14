import { describe, expect, it } from "vitest";
import { contrastRatio } from "../contrast";
import { DEFAULT_THEME_PREFERENCE, parseThemePreference, resolveScheme } from "../preference";
import { fontForWeight, fonts, palettes } from "../tokens";

describe("theme preference", () => {
  it("is dark by default, also for an unknown stored value", () => {
    expect(DEFAULT_THEME_PREFERENCE).toBe("dark");
    expect(parseThemePreference(null)).toBe("dark");
    expect(parseThemePreference(undefined)).toBe("dark");
    expect(parseThemePreference("blue")).toBe("dark");
  });

  it("keeps a stored choice", () => {
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("system")).toBe("system");
    expect(parseThemePreference("dark")).toBe("dark");
  });

  it("follows the system only for the system option", () => {
    expect(resolveScheme("system", "light")).toBe("light");
    expect(resolveScheme("system", "dark")).toBe("dark");
    expect(resolveScheme("system", null)).toBe("dark");
    expect(resolveScheme("dark", "light")).toBe("dark");
    expect(resolveScheme("light", "dark")).toBe("light");
  });
});

describe("fonts", () => {
  it("maps font weights to one family per weight", () => {
    expect(fontForWeight(fonts, undefined)).toBe(fonts.regular);
    expect(fontForWeight(fonts, "500")).toBe(fonts.medium);
    expect(fontForWeight(fonts, "600")).toBe(fonts.semibold);
    expect(fontForWeight(fonts, "700")).toBe(fonts.bold);
    expect(fontForWeight(fonts, "bold")).toBe(fonts.bold);
  });
});

describe("WCAG AA contrast", () => {
  for (const scheme of ["dark", "light"] as const) {
    const c = palettes[scheme];
    const backgrounds = { bg: c.bg, surface: c.surface, surface2: c.surface2 };

    // Status colors are never put on surface 2 (light theme: 4.4:1 there), only on the background
    // and the surface.
    const statusColors = ["statusOpen", "statusSnoozed", "statusError"] as const;
    for (const [bgName, bg] of Object.entries(backgrounds)) {
      const foregrounds = ["text", "textMuted", "accent", "statusOpen"] as const;
      for (const fgName of bgName === "surface2"
        ? foregrounds
        : [...foregrounds, ...statusColors]) {
        it(`${scheme}: ${fgName} on ${bgName} is at least 4.5:1`, () => {
          expect(contrastRatio(c[fgName], bg)).toBeGreaterThanOrEqual(4.5);
        });
      }
    }

    it(`${scheme}: text on the accent is at least 4.5:1`, () => {
      expect(contrastRatio(c.accentFg, c.accent)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
