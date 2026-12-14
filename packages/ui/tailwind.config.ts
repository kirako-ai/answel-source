import type { Config } from "tailwindcss";

const token = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];

// Tailwind palettes read from the theme variables in globals.css, so existing classes such as
// text-gray-500 or bg-red-50 follow the dark and light themes without per-class dark: variants.
const themedPalette = (name: string) =>
  Object.fromEntries(SHADES.map((shade) => [shade, token(`tw-${name}-${shade}`)]));

const THEMED_PALETTES = [
  "red",
  "orange",
  "amber",
  "yellow",
  "green",
  "blue",
  "sky",
  "indigo",
  "purple",
  "pink",
  "cyan",
];

const config: Config = {
  // The root element carries data-theme="dark" or "light" (apps/web/src/lib/theme.ts).
  darkMode: ["selector", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-geist-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        border: {
          DEFAULT: token("border"),
          strong: token("border-strong"),
        },
        input: token("input"),
        ring: token("ring"),
        background: token("background"),
        canvas: token("canvas"),
        foreground: token("foreground"),
        surface: {
          DEFAULT: token("surface"),
          2: token("surface-2"),
        },
        primary: {
          DEFAULT: token("primary"),
          foreground: token("primary-foreground"),
        },
        secondary: {
          DEFAULT: token("secondary"),
          foreground: token("secondary-foreground"),
        },
        destructive: {
          DEFAULT: token("destructive"),
          foreground: token("destructive-foreground"),
        },
        muted: {
          DEFAULT: token("muted"),
          foreground: token("muted-foreground"),
        },
        accent: {
          DEFAULT: token("accent"),
          foreground: token("accent-foreground"),
        },
        popover: {
          DEFAULT: token("popover"),
          foreground: token("popover-foreground"),
        },
        card: {
          DEFAULT: token("card"),
          foreground: token("card-foreground"),
        },
        status: {
          open: token("status-open"),
          snoozed: token("status-snoozed"),
          error: token("status-error"),
          ai: token("status-ai"),
        },
        gray: themedPalette("gray"),
        ...Object.fromEntries(THEMED_PALETTES.map((name) => [name, themedPalette(name)])),
      },
      borderRadius: {
        // docs/design.md: 6 px badges, 10 px fields and code blocks, 16 px cards.
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "6px",
        xl: "12px",
        "2xl": "16px",
      },
    },
  },
  plugins: [],
};

export default config;
