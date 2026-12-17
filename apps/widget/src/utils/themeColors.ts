export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

interface HslColor {
  h: number;
  s: number;
  l: number;
}

export const WHITE_HEX = "#ffffff";
export const DARK_TEXT_HEX = "#0a0a0a";

// Copies of the answel neutrals in apps/widget/src/styles/tokens.css, which the contrast
// computations need as values (test/themeColors.test.ts fails when they drift apart):
// --answel-bg, the window and cards, and --answel-surface-2, the agent's bubbles, hovered rows and
// chips, light and dark. Accents (links, AI badge, stars) sit on both; --answel-surface-2 is
// closer to mid-luminance, so an accent that reaches WCAG AA (>= 4.5:1) on it reaches it on
// --answel-bg as well.
export const WIDGET_LIGHT_BG = "#ffffff";
export const WIDGET_LIGHT_MUTED_BG = "#f4f4f5";
export const WIDGET_DARK_BG = "#0a0a0a";
export const WIDGET_DARK_MUTED_BG = "#171717";

// --answel-text, light and dark: the fill and accent when the client's color is too close to the
// background, and the fallback for an invalid color.
export const WIDGET_LIGHT_TEXT = "#0a0a0a";
export const WIDGET_DARK_TEXT = "#ededed";

/**
 * Below this contrast with the widget background, a filled button in the customer's color no
 * longer stands out (a graphite in dark theme, a near-white in light theme).
 */
export const MIN_PRIMARY_FILL_CONTRAST = 1.6;
const WCAG_AA_CONTRAST = 4.5;
const SEARCH_CONTRAST_MARGIN = 0.1;

const WHITE_RGB: RgbColor = { r: 255, g: 255, b: 255 };
const DARK_TEXT_RGB: RgbColor = { r: 10, g: 10, b: 10 };

export function parseHexColor(color: string): RgbColor | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) {
    return null;
  }
  const hex =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : match[1];
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  if (delta === 0) {
    return { h: 0, s: 0, l };
  }

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) / 6;
  } else if (max === gn) {
    h = ((bn - rn) / delta + 2) / 6;
  } else {
    h = ((rn - gn) / delta + 4) / 6;
  }
  return { h, s, l };
}

function hslToRgb({ h, s, l }: HslColor): RgbColor {
  if (s === 0) {
    const channel = Math.round(l * 255);
    return { r: channel, g: channel, b: channel };
  }

  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hueToChannel = (t: number) => {
    let wrapped = t;
    if (wrapped < 0) wrapped += 1;
    if (wrapped > 1) wrapped -= 1;
    if (wrapped < 1 / 6) return p + (q - p) * 6 * wrapped;
    if (wrapped < 1 / 2) return q;
    if (wrapped < 2 / 3) return p + (q - p) * (2 / 3 - wrapped) * 6;
    return p;
  };

  return {
    r: Math.round(hueToChannel(h + 1 / 3) * 255),
    g: Math.round(hueToChannel(h) * 255),
    b: Math.round(hueToChannel(h - 1 / 3) * 255),
  };
}

export function relativeLuminance({ r, g, b }: RgbColor): number {
  const toLinear = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(a: RgbColor, b: RgbColor): number {
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function contrastRatioHex(colorA: string, colorB: string): number | null {
  const rgbA = parseHexColor(colorA);
  const rgbB = parseHexColor(colorB);
  if (!rgbA || !rgbB) {
    return null;
  }
  return contrastRatio(rgbA, rgbB);
}

/**
 * Text color for content drawn on a customer's solid brand color: white, unless dark text
 * achieves higher contrast (light or neutral palettes). Invalid values fall back to white.
 */
export function readableTextOnColor(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) {
    return "white";
  }
  const contrastWithWhite = contrastRatio(rgb, WHITE_RGB);
  const contrastWithDark = contrastRatio(rgb, DARK_TEXT_RGB);
  return contrastWithDark > contrastWithWhite ? DARK_TEXT_HEX : "white";
}

/**
 * Derives a foreground variant of the customer's primary color that achieves at least `minContrast`
 * (WCAG AA 4.5:1 by default) against `backgroundHex` while preserving hue and saturation.
 */
export function accessibleAccentOnBackground(
  color: string,
  backgroundHex: string,
  minContrast = WCAG_AA_CONTRAST
): string {
  const bgRgb = parseHexColor(backgroundHex) ?? parseHexColor(WIDGET_LIGHT_MUTED_BG)!;
  const bgLum = relativeLuminance(bgRgb);
  const rgb = parseHexColor(color);
  if (!rgb) {
    return bgLum > 0.5 ? WIDGET_LIGHT_TEXT : WIDGET_DARK_TEXT;
  }

  if (contrastRatio(rgb, bgRgb) >= minContrast) {
    return rgbToHex(rgb);
  }

  const { h, s, l } = rgbToHsl(rgb);
  const shouldDarken = bgLum > 0.5;
  const target = minContrast + SEARCH_CONTRAST_MARGIN;

  let low = shouldDarken ? 0 : l;
  let high = shouldDarken ? l : 1;

  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2;
    const midRatio = contrastRatio(hslToRgb({ h, s, l: mid }), bgRgb);
    if (shouldDarken) {
      if (midRatio >= target) {
        low = mid;
      } else {
        high = mid;
      }
    } else if (midRatio >= target) {
      high = mid;
    } else {
      low = mid;
    }
  }

  let bestL = shouldDarken ? low : high;
  let candidate = hslToRgb({ h, s, l: bestL });
  let guard = 0;
  while (contrastRatio(candidate, bgRgb) < minContrast && guard < 100) {
    bestL = shouldDarken ? Math.max(0, bestL - 0.005) : Math.min(1, bestL + 0.005);
    candidate = hslToRgb({ h, s, l: bestL });
    guard += 1;
  }

  return rgbToHex(candidate);
}

/**
 * Computes a visibly distinct hover state for an accessible accent color while preserving WCAG AA
 * contrast against `backgroundHex`.
 */
export function computeHoverAccent(
  accentHex: string,
  backgroundHex: string,
  minContrast = WCAG_AA_CONTRAST
): string {
  const bgRgb = parseHexColor(backgroundHex) ?? parseHexColor(WIDGET_LIGHT_MUTED_BG)!;
  const rgb = parseHexColor(accentHex);
  if (!rgb) {
    return accessibleAccentOnBackground(accentHex, backgroundHex, minContrast);
  }

  const { h, s, l } = rgbToHsl(rgb);
  const isLightBg = relativeLuminance(bgRgb) > 0.5;

  const shiftedL = isLightBg
    ? l >= 0.14
      ? Math.max(0, l - 0.08)
      : Math.min(1, l + 0.1)
    : l <= 0.86
      ? Math.min(1, l + 0.08)
      : Math.max(0, l - 0.1);

  const shiftedHex = rgbToHex(hslToRgb({ h, s, l: shiftedL }));
  return accessibleAccentOnBackground(shiftedHex, backgroundHex, minContrast);
}

/**
 * Computes a visibly distinct hover background for filled primary buttons while preserving
 * readability of the button's foreground text.
 */
export function computePrimaryHoverFill(primaryHex: string): string {
  const rgb = parseHexColor(primaryHex);
  if (!rgb) {
    return primaryHex;
  }
  const { h, s, l } = rgbToHsl(rgb);
  const nextL = l < 0.18 ? Math.min(1, l + 0.08) : Math.max(0, l - 0.07);
  return rgbToHex(hslToRgb({ h, s, l: nextL }));
}

/**
 * Color of the filled surfaces (primary buttons, launcher, visitor bubbles, logo square): the
 * customer's primary color, or the theme's text color when the primary color is too close to the
 * widget background to be seen, like the app's "inverse" button. Invalid colors are kept as is.
 */
export function computePrimaryFill(primaryColor: string, effectiveTheme: "light" | "dark"): string {
  const background = effectiveTheme === "dark" ? WIDGET_DARK_BG : WIDGET_LIGHT_BG;
  const contrast = contrastRatioHex(primaryColor, background);
  if (contrast === null || contrast >= MIN_PRIMARY_FILL_CONTRAST) {
    return primaryColor;
  }
  return effectiveTheme === "dark" ? WIDGET_DARK_TEXT : WIDGET_LIGHT_TEXT;
}

export function computeWidgetThemeVariables(
  primaryColor: string,
  backgroundColor: string,
  effectiveTheme: "light" | "dark"
): Record<string, string> {
  const textOnPrimary = readableTextOnColor(primaryColor);
  const textOnBackground = readableTextOnColor(backgroundColor);

  // Accents start from each theme's fill, like the mockup: a graphite in dark theme, replaced by
  // the text color as a fill, gives text-colored links and badges, not a lightened grey.
  const primaryTextLight = accessibleAccentOnBackground(
    computePrimaryFill(primaryColor, "light"),
    WIDGET_LIGHT_MUTED_BG
  );
  const primaryTextHoverLight = computeHoverAccent(primaryTextLight, WIDGET_LIGHT_MUTED_BG);

  const primaryTextDark = accessibleAccentOnBackground(
    computePrimaryFill(primaryColor, "dark"),
    WIDGET_DARK_MUTED_BG
  );
  const primaryTextHoverDark = computeHoverAccent(primaryTextDark, WIDGET_DARK_MUTED_BG);

  const primaryHover = computePrimaryHoverFill(primaryColor);

  const primaryFill = computePrimaryFill(primaryColor, effectiveTheme);

  return {
    "--answel-primary-color": primaryColor,
    "--answel-background-color": backgroundColor,
    "--answel-text-on-primary": textOnPrimary,
    "--answel-text-on-background": textOnBackground,
    "--answel-primary-text-light": primaryTextLight,
    "--answel-primary-text-hover-light": primaryTextHoverLight,
    "--answel-primary-text-dark": primaryTextDark,
    "--answel-primary-text-hover-dark": primaryTextHoverDark,
    "--answel-primary-text": effectiveTheme === "dark" ? primaryTextDark : primaryTextLight,
    "--answel-primary-text-hover":
      effectiveTheme === "dark" ? primaryTextHoverDark : primaryTextHoverLight,
    "--answel-primary-hover": primaryHover,
    "--answel-primary-fill": primaryFill,
    "--answel-primary-fill-hover": computePrimaryHoverFill(primaryFill),
    "--answel-text-on-primary-fill": readableTextOnColor(primaryFill),
  };
}
