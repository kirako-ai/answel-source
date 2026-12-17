// Small building blocks shared by the SDK screens, following the widget's grammar:
// pill buttons, 1 px borders instead of shadows, mono caps labels and badges.
import React from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { AnswelTheme } from "../theme/theme";
import { withAlpha } from "../theme/contrast";
import {
  BADGE_TEXT,
  BUTTON_HEIGHT,
  FONT_SIZES,
  ICON_BUTTON_SIZE,
  LABEL_TEXT,
  RADII,
  SPACING,
} from "../theme/tokens";
import { Icon, type IconName } from "./icons";

export function Label({
  theme,
  children,
  style,
  color,
}: {
  theme: AnswelTheme;
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  color?: string;
}) {
  return <Text style={[LABEL_TEXT, { color: color ?? theme.textMuted }, style]}>{children}</Text>;
}

/** Mono caps badge tinted with `color` (AI badge, statuses). */
export function Badge({
  label,
  color,
  dot = false,
  style,
}: {
  label: string;
  color: string;
  dot?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.badge,
        { borderColor: withAlpha(color, 0.35), backgroundColor: withAlpha(color, 0.08) },
        style,
      ]}
    >
      {dot && <View style={[styles.badgeDot, { backgroundColor: color }]} />}
      <Text style={[BADGE_TEXT, { color }]}>{label}</Text>
    </View>
  );
}

export function IconButton({
  icon,
  theme,
  onPress,
  accessibilityLabel,
  color,
  testID,
}: {
  icon: IconName;
  theme: AnswelTheme;
  onPress?: () => void;
  accessibilityLabel: string;
  color?: string;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={styles.iconButton}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      testID={testID}
    >
      <Icon name={icon} color={color ?? theme.textMuted} size={18} />
    </TouchableOpacity>
  );
}

/** Pill button: filled with the client's colour, or ghost (transparent with a strong border). */
export function PillButton({
  title,
  theme,
  onPress,
  variant = "primary",
  icon,
  iconPosition = "end",
  disabled = false,
  loading = false,
  block = false,
  height = BUTTON_HEIGHT,
  style,
  testID,
}: {
  title: string;
  theme: AnswelTheme;
  onPress?: () => void;
  variant?: "primary" | "ghost";
  icon?: IconName;
  iconPosition?: "start" | "end";
  disabled?: boolean;
  loading?: boolean;
  block?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const isPrimary = variant === "primary";
  const foreground = isPrimary ? theme.textOnPrimary : theme.textColor;
  const iconNode = icon ? <Icon name={icon} color={foreground} size={16} /> : null;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      testID={testID}
      style={[
        styles.pill,
        { height },
        isPrimary
          ? { backgroundColor: theme.primaryColor }
          : { backgroundColor: "transparent", borderWidth: 1, borderColor: theme.borderStrongColor },
        block && styles.block,
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={foreground} />
      ) : (
        <>
          {iconPosition === "start" && iconNode}
          <Text style={[styles.pillText, { color: foreground }]} numberOfLines={1}>
            {title}
          </Text>
          {iconPosition === "end" && iconNode}
        </>
      )}
    </TouchableOpacity>
  );
}

/** Client logo, or a tile with the initial of `name` on the client's colour. */
export function LogoTile({
  theme,
  logoUrl,
  name,
  size = 32,
}: {
  theme: AnswelTheme;
  logoUrl?: string | null;
  name?: string | null;
  size?: number;
}) {
  const radius = size <= 24 ? RADII.badge : RADII.control;
  if (logoUrl) {
    return (
      <Image
        source={{ uri: logoUrl }}
        style={{ width: size, height: size, borderRadius: radius }}
        resizeMode="cover"
      />
    );
  }
  const initial = name?.trim().charAt(0).toUpperCase();
  if (!initial) return null;
  return (
    <View
      style={[
        styles.logoTile,
        { width: size, height: size, borderRadius: radius, backgroundColor: theme.primaryColor },
      ]}
    >
      <Text style={{ color: theme.textOnPrimary, fontWeight: "600", fontSize: size * 0.44 }}>
        {initial}
      </Text>
    </View>
  );
}

/** Bordered card with the surface colour, for grouped lists and forms. */
export function Card({
  theme,
  children,
  style,
}: {
  theme: AnswelTheme;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.card, { backgroundColor: theme.cardColor, borderColor: theme.borderColor }, style]}>
      {children}
    </View>
  );
}

/** Centered empty or loading state, without illustration. */
export function EmptyState({
  theme,
  icon,
  title,
  description,
  children,
}: {
  theme: AnswelTheme;
  icon?: IconName;
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.empty}>
      {icon && (
        <View style={[styles.emptyTile, { backgroundColor: theme.mutedColor, borderColor: theme.borderColor }]}>
          <Icon name={icon} color={theme.textMuted} size={18} />
        </View>
      )}
      <Text style={[styles.emptyTitle, { color: theme.textColor }]}>{title}</Text>
      {description ? (
        <Text style={[styles.emptyDescription, { color: theme.textMuted }]}>{description}</Text>
      ) : null}
      {children}
    </View>
  );
}

export const uiStyles = StyleSheet.create({
  input: {
    borderWidth: 1,
    borderRadius: RADII.input,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    fontSize: FONT_SIZES.body,
  },
});

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.badge,
    borderWidth: 1,
  },
  badgeDot: {
    width: 5,
    height: 5,
    borderRadius: RADII.pill,
  },
  iconButton: {
    width: ICON_BUTTON_SIZE,
    height: ICON_BUTTON_SIZE,
    borderRadius: RADII.control,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.xxl,
    borderRadius: RADII.pill,
  },
  pillText: {
    fontSize: FONT_SIZES.body,
    fontWeight: "500",
  },
  block: {
    alignSelf: "stretch",
  },
  disabled: {
    opacity: 0.5,
  },
  logoTile: {
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderWidth: 1,
    borderRadius: RADII.card,
    overflow: "hidden",
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.xxxl,
    gap: SPACING.md,
  },
  emptyTile: {
    width: 40,
    height: 40,
    borderRadius: RADII.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: SPACING.xs,
  },
  emptyTitle: {
    fontSize: FONT_SIZES.bodyLarge,
    fontWeight: "600",
    textAlign: "center",
  },
  emptyDescription: {
    fontSize: FONT_SIZES.small,
    lineHeight: 19,
    textAlign: "center",
  },
});

type TicketStatusKey = "submitted" | "in_progress" | "waiting_on_customer" | "resolved";

/** Ticket status colour: fixed status hues, neutral for a submitted ticket. */
export function ticketStatusColor(theme: AnswelTheme, status: TicketStatusKey): string {
  switch (status) {
    case "resolved":
      return theme.statusOpenColor;
    case "waiting_on_customer":
      return theme.statusPendingColor;
    case "in_progress":
      return theme.accentColor;
    default:
      return theme.textMuted;
  }
}
