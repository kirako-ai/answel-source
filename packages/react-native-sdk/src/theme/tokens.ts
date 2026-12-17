// answel design tokens for the SDK screens: neutrals from brand/tokens.css, radii, spacing,
// type sizes and fonts. The client's colour is applied on top (see contrast.ts).
import { Platform, type TextStyle } from "react-native";

export const NEUTRALS = {
  light: {
    bg: "#ffffff",
    surface: "#fafafa",
    surface2: "#f4f4f5",
    border: "#e5e5e5",
    borderStrong: "#d4d4d4",
    text: "#0a0a0a",
    muted: "#6b6b6b",
  },
  dark: {
    bg: "#0a0a0a",
    surface: "#111111",
    surface2: "#171717",
    border: "#262626",
    borderStrong: "#3d3d3d",
    text: "#ededed",
    muted: "#a1a1a1",
  },
} as const;

/** Status colours (open, snoozed / pending, error), the only hues answel fixes. */
export const STATUS_COLORS = {
  light: { open: "#15803d", snoozed: "#a16207", error: "#dc2626" },
  dark: { open: "#4ade80", snoozed: "#fbbf24", error: "#f87171" },
} as const;

export const RADII = {
  badge: 6,
  control: 8,
  input: 10,
  card: 12,
  panel: 16,
  bubble: 16,
  /** Corner of a chat bubble on its author's side. */
  bubbleTail: 4,
  pill: 999,
} as const;

export const SPACING = {
  xxs: 2,
  xs: 4,
  sm: 6,
  md: 8,
  ml: 10,
  lg: 12,
  xl: 14,
  xxl: 16,
  xxxl: 24,
} as const;

export const FONT_SIZES = {
  label: 10.5,
  caption: 12,
  small: 13,
  body: 14,
  bodyLarge: 15,
  title: 17,
  display: 22,
} as const;

/** System font everywhere (no font is bundled); monospace for labels and badges. */
export const FONTS = {
  mono: Platform.OS === "ios" ? "Menlo" : "monospace",
} as const;

/** Mono caps label (timestamps, section titles, counters). */
export const LABEL_TEXT: TextStyle = {
  fontFamily: FONTS.mono,
  fontSize: FONT_SIZES.label,
  fontWeight: "500",
  letterSpacing: 0.8,
  textTransform: "uppercase",
};

/** Mono caps badge (AI badge, statuses). */
export const BADGE_TEXT: TextStyle = {
  fontFamily: FONTS.mono,
  fontSize: 10,
  fontWeight: "600",
  letterSpacing: 0.8,
  textTransform: "uppercase",
};

export const BUTTON_HEIGHT = 40;
export const ICON_BUTTON_SIZE = 32;

/** Backdrop behind a modal post. */
export const SCRIM = "rgba(0,0,0,0.5)";
