import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { Logo } from "../../src/components/Logo";
import { Text } from "../../src/components/Themed";
import { createUseStyles, useTheme } from "../../src/theme";
import { Redirect } from "expo-router";
import { useBackend } from "../../src/contexts/BackendContext";

// Entry of the auth group: goes to sign-in once the configured backend is reachable.
export default function AuthEntryScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const { activeBackend, isLoading, retry } = useBackend();

  if (activeBackend) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <View style={styles.container}>
      <Logo width={140} style={styles.logo} />
      <Text style={styles.title}>Service unavailable</Text>
      <Text style={styles.subtitle}>
        We can&apos;t reach the service right now. Check your connection and try again.
      </Text>
      <TouchableOpacity
        style={[styles.button, isLoading && styles.buttonDisabled]}
        onPress={retry}
        disabled={isLoading}
      >
        {isLoading ? (
          <ActivityIndicator color={theme.colors.accentFg} />
        ) : (
          <Text style={styles.buttonText}>Try again</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: t.colors.bg,
  },
  logo: {
    alignSelf: "center",
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: "500",
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: t.colors.textMuted,
    textAlign: "center",
    marginBottom: 24,
  },
  button: {
    backgroundColor: t.colors.accent,
    borderRadius: t.radii.button,
    padding: 16,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: t.colors.accentFg,
    fontSize: 16,
    fontWeight: "600",
  },
}));
