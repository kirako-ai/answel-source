import { useRef, useState } from "react";
import {
  View,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { router } from "expo-router";
import { Logo } from "../../src/components/Logo";
import { Text, TextInput } from "../../src/components/Themed";
import { createUseStyles, useTheme } from "../../src/theme";
import { useAuth } from "../../src/contexts/AuthContext";
import { OAuthButtons } from "../../src/components/OAuthButtons";
import { getErrorMessage } from "../../src/utils/errorMessage";
import { getAuthRoute } from "../../src/utils/authNavigation";
import type { OAuthProviderId } from "../../src/utils/oauthSignIn";
import { createSubmitLock, runWithSubmitLock } from "../../src/utils/submitLock";

export default function SignupScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const submitLockRef = useRef(createSubmitLock());
  const { sendOTPCode, loginWithOTP, completeSignupProfile, signInWithOAuth } = useAuth();

  // The server creates the account and a default workspace on the first OAuth sign-in
  const handleOAuth = async (provider: OAuthProviderId) => {
    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await signInWithOAuth(provider);
      } catch (error) {
        Alert.alert("Signup Failed", getErrorMessage(error, "An error occurred"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  const handleSendOTPForSignup = async () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail) {
      Alert.alert("Error", "Please enter name and email");
      return;
    }

    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await sendOTPCode(trimmedEmail);
        setOtpSent(true);
        Alert.alert("Code Sent", "Check your email for the sign-up code");
      } catch (error) {
        Alert.alert("Error", getErrorMessage(error, "Failed to send code"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  const handleOTPVerifySignup = async () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedOtpCode = otpCode.trim();

    if (!trimmedName || !trimmedEmail || !trimmedOtpCode) {
      Alert.alert("Error", "Please enter name, email, and verification code");
      return;
    }

    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await loginWithOTP(trimmedEmail, trimmedOtpCode);
        await completeSignupProfile(trimmedName, workspaceName);
      } catch (error) {
        Alert.alert("Signup Failed", getErrorMessage(error, "An error occurred"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Logo width={168} style={styles.logo} />
          <Text style={styles.subtitle}>Create your account</Text>

          <OAuthButtons onPress={(provider) => void handleOAuth(provider)} disabled={isLoading} />

          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Your name *"
              value={name}
              onChangeText={setName}
              autoComplete="name"
              returnKeyType="next"
            />

            <TextInput
              style={styles.input}
              placeholder="Email *"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              returnKeyType={otpSent ? "next" : "send"}
              onSubmitEditing={() => {
                if (!otpSent) {
                  void handleSendOTPForSignup();
                }
              }}
            />

            <TextInput
              style={styles.input}
              placeholder="Workspace name (optional)"
              value={workspaceName}
              onChangeText={setWorkspaceName}
              returnKeyType={otpSent ? "next" : "send"}
              onSubmitEditing={() => {
                if (!otpSent) {
                  void handleSendOTPForSignup();
                }
              }}
            />

            {otpSent && (
              <TextInput
                style={styles.input}
                placeholder="6-digit code"
                value={otpCode}
                onChangeText={setOtpCode}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={6}
                returnKeyType="go"
                onSubmitEditing={() => {
                  void handleOTPVerifySignup();
                }}
              />
            )}

            <TouchableOpacity
              style={[styles.button, isLoading && styles.buttonDisabled]}
              onPress={otpSent ? handleOTPVerifySignup : handleSendOTPForSignup}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.colors.accentFg} />
              ) : (
                <Text style={styles.buttonText}>
                  {otpSent ? "Verify & Create Account" : "Send Code"}
                </Text>
              )}
            </TouchableOpacity>

            {otpSent && (
              <TouchableOpacity
                style={styles.resendButton}
                onPress={handleSendOTPForSignup}
                disabled={isLoading}
              >
                <Text style={styles.resendText}>Resend Code</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => router.push(getAuthRoute("login"))}>
              <Text style={styles.linkText}>Sign In</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = createUseStyles((t) => ({
  container: {
    flex: 1,
    backgroundColor: t.colors.bg,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    alignSelf: "center",
    marginBottom: 16,
  },
  subtitle: {
    fontSize: 16,
    color: t.colors.textMuted,
    textAlign: "center",
    marginBottom: 32,
  },
  form: {
    gap: 16,
  },
  input: {
    backgroundColor: t.colors.surface,
    borderWidth: 1,
    borderColor: t.colors.borderStrong,
    borderRadius: t.radii.input,
    padding: 16,
    fontSize: 16,
  },
  // Main action of the screen: accent
  button: {
    backgroundColor: t.colors.accent,
    borderRadius: t.radii.button,
    padding: 16,
    alignItems: "center",
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: t.colors.accentFg,
    fontSize: 16,
    fontWeight: "600",
  },
  resendButton: {
    alignItems: "center",
    paddingVertical: 8,
  },
  resendText: {
    color: t.colors.accent,
    fontSize: 14,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 24,
  },
  footerText: {
    color: t.colors.textMuted,
  },
  linkText: {
    color: t.colors.accent,
    fontWeight: "600",
  },
}));
