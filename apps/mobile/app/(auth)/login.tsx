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

export default function LoginScreen() {
  const styles = useStyles();
  const theme = useTheme();
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  // Store review demo account: an access code instead of an e-mailed code (#36)
  const [accessCodeMode, setAccessCodeMode] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const submitLockRef = useRef(createSubmitLock());
  const { loginWithOTP, sendOTPCode, loginWithAccessCode, signInWithOAuth } = useAuth();

  const handleOAuth = async (provider: OAuthProviderId) => {
    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await signInWithOAuth(provider);
      } catch (error) {
        Alert.alert("Login Failed", getErrorMessage(error, "An error occurred"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  const handleSendOTP = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      Alert.alert("Error", "Please enter your email");
      return;
    }

    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await sendOTPCode(trimmedEmail);
        setOtpSent(true);
        Alert.alert("Code Sent", "Check your email for the sign-in code");
      } catch (error) {
        Alert.alert("Error", getErrorMessage(error, "Failed to send code"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  const handleOTPLogin = async () => {
    const trimmedEmail = email.trim();
    const trimmedOtpCode = otpCode.trim();

    if (!trimmedEmail || !trimmedOtpCode) {
      Alert.alert("Error", "Please enter email and verification code");
      return;
    }

    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await loginWithOTP(trimmedEmail, trimmedOtpCode);
      } catch (error) {
        Alert.alert("Login Failed", getErrorMessage(error, "An error occurred"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  const handleAccessCodeLogin = async () => {
    const trimmedEmail = email.trim();
    const trimmedCode = accessCode.trim();
    if (!trimmedEmail || !trimmedCode) {
      Alert.alert("Error", "Please enter email and access code");
      return;
    }

    await runWithSubmitLock(submitLockRef.current, async () => {
      setIsLoading(true);
      try {
        await loginWithAccessCode(trimmedEmail, trimmedCode);
      } catch (error) {
        Alert.alert("Login Failed", getErrorMessage(error, "Invalid email or access code"));
      } finally {
        setIsLoading(false);
      }
    });
  };

  const toggleAccessCode = () => {
    setAccessCodeMode((current) => !current);
    setOtpSent(false);
    setOtpCode("");
    setAccessCode("");
  };

  const onSubmit = accessCodeMode
    ? handleAccessCodeLogin
    : otpSent
      ? handleOTPLogin
      : handleSendOTP;
  const submitLabel = accessCodeMode ? "Sign In" : otpSent ? "Verify & Sign In" : "Send Code";

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Logo width={168} style={styles.logo} />
          <Text style={styles.subtitle}>Sign in to your account</Text>

          <OAuthButtons onPress={(provider) => void handleOAuth(provider)} disabled={isLoading} />

          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              returnKeyType={otpSent || accessCodeMode ? "next" : "send"}
              onSubmitEditing={() => {
                if (!otpSent && !accessCodeMode) {
                  void handleSendOTP();
                }
              }}
            />

            {accessCodeMode && (
              <TextInput
                style={styles.input}
                placeholder="Access code"
                value={accessCode}
                onChangeText={setAccessCode}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                returnKeyType="go"
                onSubmitEditing={() => {
                  void handleAccessCodeLogin();
                }}
              />
            )}

            {otpSent && !accessCodeMode && (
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
                  void handleOTPLogin();
                }}
              />
            )}

            <TouchableOpacity
              style={[styles.button, isLoading && styles.buttonDisabled]}
              onPress={onSubmit}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.colors.accentFg} />
              ) : (
                <Text style={styles.buttonText}>{submitLabel}</Text>
              )}
            </TouchableOpacity>

            {otpSent && !accessCodeMode && (
              <TouchableOpacity
                style={styles.resendButton}
                onPress={handleSendOTP}
                disabled={isLoading}
              >
                <Text style={styles.resendText}>Resend Code</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.resendButton}
              onPress={toggleAccessCode}
              disabled={isLoading}
              accessibilityRole="button"
            >
              <Text style={styles.accessCodeText}>
                {accessCodeMode ? "Sign in with an email code" : "Sign in with an access code"}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            <Text style={styles.footerText}>Don&apos;t have an account? </Text>
            <TouchableOpacity onPress={() => router.push(getAuthRoute("signup"))}>
              <Text style={styles.linkText}>Sign Up</Text>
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
  accessCodeText: {
    color: t.colors.textMuted,
    fontSize: 13,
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
