"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@answel/ui";
import { AnswelLogo } from "@/components/AnswelLogo";
import { useAuthOptional, type OAuthProvider } from "@/contexts/AuthContext";
import { useBackend } from "@/contexts/BackendContext";
import { BackendUnavailable } from "@/components/BackendUnavailable";
import { OAuthSignInButtons } from "@/components/OAuthSignInButtons";
import { Mail } from "lucide-react";
import {
  mapOAuthSignInError,
  mapOtpSendError,
  mapOtpVerifyError,
  getPostAuthPath,
  withAuthRequestTimeout,
  type AuthUiError,
} from "@/lib/authUi";

type EmailCodeStep = "email" | "code";

function LoginForm() {
  const router = useRouter();
  const auth = useAuthOptional();
  const { loginWithOTP, sendOTPCode, signInWithProvider } = auth ?? {
    loginWithOTP: async () => {},
    sendOTPCode: async () => {},
    signInWithProvider: async () => {},
  };
  const { activeBackend } = useBackend();
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<AuthUiError | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [emailCodeStep, setEmailCodeStep] = useState<EmailCodeStep>("email");

  if (!activeBackend) {
    return null;
  }

  const errorMessage = error?.message;

  const handleProviderSignIn = async (provider: OAuthProvider) => {
    if (isLoading || isRedirecting) {
      return;
    }

    setError(null);
    setIsRedirecting(true);

    try {
      // On success the browser leaves for the provider: keep the form disabled meanwhile.
      await withAuthRequestTimeout(() => signInWithProvider(provider));
    } catch (err) {
      setError(mapOAuthSignInError(err));
      setIsRedirecting(false);
    }
  };

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading || isRedirecting) {
      return;
    }

    setError(null);
    setIsLoading(true);

    try {
      await withAuthRequestTimeout(() => sendOTPCode(email));
      setEmailCodeStep("code");
    } catch (err) {
      setError(mapOtpSendError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) {
      return;
    }

    setError(null);
    setIsLoading(true);

    try {
      await withAuthRequestTimeout(() => loginWithOTP(email, otpCode));
      router.push(getPostAuthPath());
    } catch (err) {
      setError(mapOtpVerifyError(err));
    } finally {
      setIsLoading(false);
    }
  };

  if (emailCodeStep === "code") {
    return (
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <Mail className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">Enter verification code</CardTitle>
          <CardDescription>
            We sent a 6-digit code to <strong>{email}</strong>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleVerifyCode} className="space-y-4">
            {errorMessage && (
              <div className="p-3 text-sm text-red-600 bg-red-50 rounded-md">{errorMessage}</div>
            )}

            <div className="space-y-2">
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="text-center text-2xl tracking-widest"
                autoFocus
                required
              />
            </div>

            <p className="text-sm text-muted-foreground text-center">
              The code will expire in 10 minutes.
            </p>

            <Button type="submit" className="w-full" disabled={isLoading || otpCode.length !== 6}>
              {isLoading ? "Verifying..." : "Verify Code"}
            </Button>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setEmailCodeStep("email");
                  setOtpCode("");
                  setError(null);
                }}
              >
                Change email
              </Button>
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={async () => {
                  if (isLoading) {
                    return;
                  }

                  setError(null);
                  setIsLoading(true);
                  try {
                    await withAuthRequestTimeout(() => sendOTPCode(email));
                  } catch (err) {
                    setError(mapOtpSendError(err));
                  } finally {
                    setIsLoading(false);
                  }
                }}
                disabled={isLoading}
              >
                Resend code
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle className="flex justify-center pb-2">
          <AnswelLogo className="h-7 w-auto text-foreground" />
        </CardTitle>
        <CardDescription>Sign in to your account</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {errorMessage && (
          <div className="p-3 text-sm text-red-600 bg-red-50 rounded-md">{errorMessage}</div>
        )}

        <OAuthSignInButtons
          onSelect={(provider) => void handleProviderSignIn(provider)}
          disabled={isLoading || isRedirecting}
        />

        <form onSubmit={handleSendCode} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="otp-email" className="text-sm font-medium">
              Email
            </label>
            <Input
              id="otp-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          <p className="text-sm text-muted-foreground">
            We&apos;ll send you a 6-digit code to sign in.
          </p>

          <Button type="submit" className="w-full" disabled={isLoading || isRedirecting}>
            {isLoading ? "Sending..." : "Send verification code"}
          </Button>
        </form>

        <div className="text-center text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="text-primary hover:underline">
            Sign up
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { activeBackend } = useBackend();
  const auth = useAuthOptional();
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const isLoading = auth?.isLoading ?? false;
  const defaultHomePath = auth?.defaultHomePath ?? "/inbox";
  const isHomeRouteLoading = auth?.isHomeRouteLoading ?? false;

  // Redirect authenticated users to their default home, or back to the invitation they came from.
  useEffect(() => {
    if (!isLoading && isAuthenticated && !isHomeRouteLoading) {
      const postAuthPath = getPostAuthPath();
      router.replace(postAuthPath === "/" ? defaultHomePath : postAuthPath);
    }
  }, [defaultHomePath, isAuthenticated, isHomeRouteLoading, isLoading, router]);

  // Show loading while checking auth
  if (isLoading || (isAuthenticated && isHomeRouteLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    );
  }

  // Already authenticated, redirecting
  if (isAuthenticated) {
    return null;
  }

  if (!activeBackend) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="w-full max-w-md">
          <BackendUnavailable />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <LoginForm />
    </div>
  );
}
