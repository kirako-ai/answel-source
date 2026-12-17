// Colour helpers for the client's brand colour, ported from the widget mock-up
// (docs/design/widget-maquette-v1.html). Pure functions, no React Native import.

export const WHITE = "#ffffff";
export const NEAR_BLACK = "#0a0a0a";

/** Below this contrast against the background, the brand colour is replaced by the text colour. */
export const MIN_FILL_CONTRAST = 1.6;
/** WCAG AA for normal text. */
export const MIN_TEXT_CONTRAST = 4.5;

type Rgb = [number, number, number];

export function parseHex(color: string): Rgb | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const hex =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : match[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function toHex(rgb: Rgb): string {
  return (
    "#" +
    rgb
      .map((v) =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colours (1 when one of them is not a valid hex colour). */
export function contrastRatio(a: string, b: string): number {
  const ra = parseHex(a);
  const rb = parseHex(b);
  if (!ra || !rb) return 1;
  const la = luminance(ra);
  const lb = luminance(rb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Linear mix of `a` towards `b` (t = 0 gives a, t = 1 gives b). */
export function mixHex(a: string, b: string, t: number): string {
  const ra = parseHex(a);
  const rb = parseHex(b);
  if (!ra || !rb) return a;
  return toHex(ra.map((v, i) => v + (rb[i] - v) * t) as Rgb);
}

/** Alpha variant of a hex colour (`#rrggbbaa`), for tinted badge backgrounds and borders. */
export function withAlpha(color: string, alpha: number): string {
  const rgb = parseHex(color);
  if (!rgb) return color;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return toHex(rgb) + a;
}

export interface BrandColors {
  /** Fill for buttons, visitor bubbles, launcher: the client colour, or the text colour if too close to the background. */
  fill: string;
  /** Text and icons drawn on `fill`: white or near black, whichever contrasts more. */
  onFill: string;
  /** Accent for text on the background (AI badge, links, stars): `fill` darkened or lightened to 4.5:1. */
  accent: string;
}

/**
 * Derives the colours drawn from the client's primary colour, as the widget does:
 * - fill: the primary colour, unless its contrast with the background is under 1.6
 *   (a graphite in dark theme), then the text colour;
 * - onFill: white or #0a0a0a by WCAG ratio;
 * - accent: fill mixed towards black (light) or white (dark) until 4.5:1 on the background.
 */
export function computeBrandColors(
  primaryColor: string,
  isDark: boolean,
  background: string,
  text: string
): BrandColors {
  const primary = parseHex(primaryColor) ? toHex(parseHex(primaryColor)!) : text;
  const fill = contrastRatio(primary, background) < MIN_FILL_CONTRAST ? text : primary;
  const onFill = contrastRatio(fill, WHITE) >= contrastRatio(fill, NEAR_BLACK) ? WHITE : NEAR_BLACK;
  const target = isDark ? "#ffffff" : "#000000";
  let accent = fill;
  let t = 0;
  while (contrastRatio(accent, background) < MIN_TEXT_CONTRAST && t < 1) {
    t = Math.min(1, t + 0.05);
    accent = mixHex(fill, target, t);
  }
  return { fill, onFill, accent };
}
