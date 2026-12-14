import { View, TouchableOpacity, StyleSheet } from "react-native";
import { OAUTH_PROVIDERS, type OAuthProviderId } from "../utils/oauthSignIn";
import { Text } from "./Themed";
import { createUseStyles } from "../theme";

interface OAuthButtonsProps {
  onPress: (provider: OAuthProviderId) => void;
  disabled?: boolean;
}

/** "Continue with Google / GitHub / Apple", followed by an "or" separator. */
export function OAuthButtons({ onPress, disabled = false }: OAuthButtonsProps) {
  const styles = useStyles();
  return (
    <View style={styles.container}>
      {OAUTH_PROVIDERS.map((provider) => (
        <TouchableOpacity
          key={provider.id}
          testID={`oauth-${provider.id}`}
          accessibilityRole="button"
          style={[styles.button, disabled && styles.buttonDisabled]}
          onPress={() => onPress(provider.id)}
          disabled={disabled}
        >
          <Text style={styles.buttonText}>{provider.label}</Text>
        </TouchableOpacity>
      ))}

      <View style={styles.separator}>
        <View style={styles.separatorLine} />
        <Text style={styles.separatorText}>or</Text>
        <View style={styles.separatorLine} />
      </View>
    </View>
  );
}

const useStyles = createUseStyles((t) => ({
  container: {
    gap: 12,
    marginBottom: 12,
  },
  button: {
    backgroundColor: t.colors.bg,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    borderRadius: t.radii.button,
    padding: 16,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: t.colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
  separator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
  },
  separatorLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: t.colors.borderStrong,
  },
  separatorText: {
    color: t.colors.textMuted,
    fontFamily: t.fonts.mono,
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.96,
  },
}));
