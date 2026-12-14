// answel identity tokens (docs/design.md, brand/tokens.css). Same values as the web app.
// Dark is the default theme, light is the user's choice.

export interface ThemeColors {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  accent: string;
  accentFg: string;
  statusOpen: string;
  statusSnoozed: string;
  statusError: string;
  overlay: string;
}

export type ThemeScheme = "dark" | "light";

export const darkColors: ThemeColors = {
  bg: "#0a0a0a",
  surface: "#111111",
  surface2: "#171717",
  border: "#262626",
  borderStrong: "#3d3d3d",
  text: "#ededed",
  textMuted: "#a1a1a1",
  accent: "#5ce1e6",
  accentFg: "#0a0a0a",
  statusOpen: "#4ade80",
  statusSnoozed: "#fbbf24",
  statusError: "#f87171",
  overlay: "rgba(0,0,0,0.7)",
};

export const lightColors: ThemeColors = {
  bg: "#ffffff",
  surface: "#fafafa",
  surface2: "#f4f4f5",
  border: "#e5e5e5",
  borderStrong: "#d4d4d4",
  text: "#0a0a0a",
  textMuted: "#6b6b6b",
  accent: "#077a82",
  accentFg: "#ffffff",
  statusOpen: "#15803d",
  statusSnoozed: "#a16207",
  statusError: "#dc2626",
  overlay: "rgba(0,0,0,0.4)",
};

export const palettes: Record<ThemeScheme, ThemeColors> = {
  dark: darkColors,
  light: lightColors,
};

// React Native has no variable fonts: one family name per weight.
export interface ThemeFonts {
  regular: string;
  medium: string;
  semibold: string;
  bold: string;
  mono: string;
}

export const fonts: ThemeFonts = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  mono: "GeistMono_500Medium",
};

export const radii = {
  badge: 6,
  input: 10,
  card: 16,
  button: 999,
} as const;

/** Picks the font family for a `fontWeight` style value. */
export function fontForWeight(family: ThemeFonts, weight: string | number | undefined): string {
  switch (String(weight ?? "400")) {
    case "700":
    case "800":
    case "900":
    case "bold":
      return family.bold;
    case "600":
      return family.semibold;
    case "500":
      return family.medium;
    default:
      return family.regular;
  }
}
