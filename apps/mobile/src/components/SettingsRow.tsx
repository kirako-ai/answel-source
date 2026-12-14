import { View, TouchableOpacity, Switch } from "react-native";
import { ReactNode } from "react";
import { Text } from "./Themed";
import { createUseStyles, useTheme } from "../theme";

interface SettingsRowProps {
  label: string;
  value?: string;
  onPress?: () => void;
  rightElement?: ReactNode;
  showChevron?: boolean;
  isLast?: boolean;
}

export function SettingsRow({
  label,
  value,
  onPress,
  rightElement,
  showChevron = false,
  isLast = false,
}: SettingsRowProps) {
  const styles = useStyles();
  const content = (
    <View style={[styles.row, !isLast && styles.rowBorder]}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.rightSide}>
        {value && <Text style={styles.value}>{value}</Text>}
        {rightElement}
        {showChevron && <Text style={styles.chevron}>›</Text>}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.7}>
        {content}
      </TouchableOpacity>
    );
  }

  return content;
}

interface SettingsSwitchRowProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  isLast?: boolean;
}

export function SettingsSwitchRow({
  label,
  value,
  onValueChange,
  isLast = false,
}: SettingsSwitchRowProps) {
  const styles = useStyles();
  const theme = useTheme();
  return (
    <View style={[styles.row, !isLast && styles.rowBorder]}>
      <Text style={styles.label}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.borderStrong, true: theme.colors.accent }}
        thumbColor={theme.colors.bg}
        ios_backgroundColor={theme.colors.borderStrong}
      />
    </View>
  );
}

const useStyles = createUseStyles((t) => ({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    backgroundColor: t.colors.bg,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: t.colors.border,
  },
  label: {
    fontSize: 16,
    color: t.colors.text,
    flex: 1,
  },
  rightSide: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  value: {
    fontSize: 16,
    color: t.colors.textMuted,
  },
  chevron: {
    fontSize: 20,
    color: t.colors.textMuted,
    marginLeft: 4,
  },
}));
