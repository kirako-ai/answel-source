import { View, ViewStyle } from "react-native";
import { ReactNode } from "react";
import { Text } from "./Themed";
import { createUseStyles } from "../theme";

interface SettingsSectionProps {
  title: string;
  children: ReactNode;
  style?: ViewStyle;
}

export function SettingsSection({ title, children, style }: SettingsSectionProps) {
  const styles = useStyles();
  return (
    <View style={[styles.section, style]}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionContent}>{children}</View>
    </View>
  );
}

const useStyles = createUseStyles((t) => ({
  section: {
    marginBottom: 24,
  },
  // Label: Geist Mono capitals (docs/design.md)
  sectionTitle: {
    fontFamily: t.fonts.mono,
    fontSize: 12,
    color: t.colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.96,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionContent: {
    backgroundColor: t.colors.bg,
    borderRadius: t.radii.card,
    borderWidth: 1,
    borderColor: t.colors.border,
    overflow: "hidden",
  },
}));
