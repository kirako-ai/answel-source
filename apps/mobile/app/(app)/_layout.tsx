import { Redirect, Stack } from "expo-router";
import { useBackend } from "../../src/contexts/BackendContext";
import { NotificationProvider } from "../../src/contexts/NotificationContext";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { useAuth } from "../../src/contexts/AuthContext";
import { useTheme } from "../../src/theme";

export default function AppLayout() {
  const theme = useTheme();
  const { activeBackend, isLoading: backendLoading } = useBackend();

  if (backendLoading) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.colors.bg }]}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
      </View>
    );
  }

  if (!activeBackend) {
    return <Redirect href="/(auth)" />;
  }

  return <AppLayoutContent />;
}

function AppLayoutContent() {
  const theme = useTheme();
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.colors.bg }]}>
        <ActivityIndicator size="large" color={theme.colors.accent} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <NotificationProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.colors.bg },
          headerTintColor: theme.colors.text,
          headerTitleStyle: { fontFamily: theme.fonts.semibold, color: theme.colors.text },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: theme.colors.bg },
        }}
      >
        <Stack.Screen name="invitations" options={{ title: "Invitations" }} />
        <Stack.Screen name="workspace" options={{ title: "Select Workspace" }} />
        <Stack.Screen name="onboarding" options={{ title: "Onboarding" }} />
        <Stack.Screen name="index" options={{ title: "Inbox", headerShown: true }} />
        <Stack.Screen name="conversation/[id]" options={{ title: "Conversation" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="delete-account" options={{ title: "Delete Account" }} />
      </Stack>
    </NotificationProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
