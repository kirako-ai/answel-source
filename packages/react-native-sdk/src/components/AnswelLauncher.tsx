import React from "react";
import { TouchableOpacity, View, Text, StyleSheet, Image, type ViewStyle } from "react-native";
import { useConversations } from "../hooks/useConversations";
import { useMessengerSettings } from "../hooks/useMessengerSettings";
import { FONTS, RADII, STATUS_COLORS } from "../theme/tokens";
import { contrastRatio, NEAR_BLACK, WHITE } from "../theme/contrast";
import { Icon } from "./icons";

interface AnswelLauncherProps {
  onPress?: () => void;
  style?: ViewStyle;
  iconColor?: string;
  backgroundColor?: string;
  size?: number;
  position?: "bottom-right" | "bottom-left";
  /** Override spacing from edge (uses messenger settings if not provided) */
  spacing?: number;
  /** Test ID for E2E testing */
  testID?: string;
}

export function AnswelLauncher({
  onPress,
  style,
  iconColor,
  backgroundColor,
  size = 56,
  position,
  spacing,
  testID,
}: AnswelLauncherProps) {
  const { totalUnread } = useConversations();
  const { settings, theme } = useMessengerSettings();

  // Don't render if launcher is disabled in settings
  if (!settings.showLauncher) {
    return null;
  }

  const handlePress = () => {
    if (onPress) {
      onPress();
    }
  };

  // Use settings for position/spacing, but allow prop overrides
  const effectivePosition =
    position ?? (settings.launcherPosition === "left" ? "bottom-left" : "bottom-right");
  const effectiveSpacing = spacing ?? settings.launcherSideSpacing;
  const effectiveBottomSpacing = settings.launcherBottomSpacing;
  const effectiveBgColor = backgroundColor ?? theme.primaryColor;
  const effectiveIconColor =
    iconColor ??
    (backgroundColor
      ? contrastRatio(backgroundColor, WHITE) >= contrastRatio(backgroundColor, NEAR_BLACK)
        ? WHITE
        : NEAR_BLACK
      : theme.textOnPrimary);

  const positionStyle =
    effectivePosition === "bottom-right"
      ? { right: effectiveSpacing, bottom: effectiveBottomSpacing }
      : { left: effectiveSpacing, bottom: effectiveBottomSpacing };

  return (
    <TouchableOpacity
      onPress={handlePress}
      style={[
        styles.container,
        positionStyle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: effectiveBgColor,
        },
        style,
      ]}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Open messenger"
      testID={testID}
    >
      {settings.launcherIconUrl ? (
        <Image
          source={{ uri: settings.launcherIconUrl }}
          style={{ width: size * 0.5, height: size * 0.5 }}
          resizeMode="contain"
        />
      ) : (
        <Icon name="chat" color={effectiveIconColor} size={Math.round(size * 0.43)} />
      )}
      {totalUnread > 0 && (
        <View style={[styles.badge, { backgroundColor: STATUS_COLORS.light.error }]}>
          <Text style={styles.badgeText}>
            {totalUnread > 99 ? "99+" : totalUnread}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    justifyContent: "center",
    alignItems: "center",
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -2,
    borderRadius: RADII.pill,
    minWidth: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 5,
  },
  badgeText: {
    color: WHITE,
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: "600",
  },
});
