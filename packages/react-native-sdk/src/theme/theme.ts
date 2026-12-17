import { computeBrandColors } from "./contrast";
import { NEUTRALS, STATUS_COLORS } from "./tokens";

export interface AnswelTheme {
  /** Fill drawn from the client's colour (buttons, visitor bubbles, launcher). Replaced by the text colour when too close to the background. */
  primaryColor: string;
  /** Client's background colour setting, as configured. */
  backgroundColor: string;
  /** Text and icons on `primaryColor`: white or near black, whichever reads better. */
  textOnPrimary: string;
  textColor: string;
  textMuted: string;
  /** Screen background. */
  surfaceColor: string;
  /** Cards and grouped lists. */
  cardColor: string;
  /** Agent bubbles, tiles, tracks. */
  mutedColor: string;
  borderColor: string;
  isDark: boolean;
  /** Client's colour adjusted to 4.5:1 on the background: AI badge, links, stars, active states. */
  accentColor: string;
  /** Input and secondary button borders. */
  borderStrongColor: string;
  statusOpenColor: string;
  statusPendingColor: string;
  statusErrorColor: string;
}

export function createAnswelTheme(
  primaryColor: string,
  backgroundColor: string,
  isDark: boolean
): AnswelTheme {
  const n = isDark ? NEUTRALS.dark : NEUTRALS.light;
  const status = isDark ? STATUS_COLORS.dark : STATUS_COLORS.light;
  const brand = computeBrandColors(primaryColor, isDark, n.bg, n.text);
  return {
    primaryColor: brand.fill,
    backgroundColor,
    textOnPrimary: brand.onFill,
    textColor: n.text,
    textMuted: n.muted,
    surfaceColor: n.bg,
    cardColor: n.surface,
    mutedColor: n.surface2,
    borderColor: n.border,
    isDark,
    accentColor: brand.accent,
    borderStrongColor: n.borderStrong,
    statusOpenColor: status.open,
    statusPendingColor: status.snoozed,
    statusErrorColor: status.error,
  };
}

/** Same theme with another client colour (components accept a `primaryColor` prop override). */
export function withPrimaryColor(theme: AnswelTheme, primaryColor?: string): AnswelTheme {
  if (!primaryColor) return theme;
  return createAnswelTheme(primaryColor, theme.backgroundColor, theme.isDark);
}
