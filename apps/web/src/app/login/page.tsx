"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from "@answel/ui";
import { AnswelLogo } from "@/components/AnswelLogo";
import { useAuthOptional, type OAuthProvider } from "@/contexts/AuthContext";
import { useBackend } from "@/contexts/BackendContext";
import { BackendUnavailable } from "@/components/BackendUnavailable";
import { OAuthSignInButtons } from "@/components/OAuthSignInButtons";
import { AlertCircle, Mail } from "lucide-react";
import {
  mapOAuthSignInError,
  mapOtpSendError,
  mapOtpVerifyError,
  getPostAuthPath,
  withAuthRequestTimeout,
  type AuthUiError,
} from "@/lib/authUi";
import { rememberPendingAuthMethod } from "@/lib/analytics";
import { AppCookieSettingsLink } from "@/components/ConsentBanner";

type EmailCodeStep = "email" | "code";

/** Terminal 2.0 entry canvas: dot grid, top beam and the centered answel mark. */
function AuthShell({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="relative isolate flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 py-12">
      <div
        aria-hidden="true"
        className="terminal-dot-grid pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_70%_55%_at_50%_0%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="terminal-ambient-beam pointer-events-none absolute inset-x-0 top-0 -z-10 h-[28rem]"
      />
      <AnswelLogo className="mb-8 h-7 w-auto text-foreground" />
      <div className="w-full max-w-md">{children}</div>
      <div className="mt-6">
        <AppCookieSettingsLink />
      </div>
    </div>
  );
}

function AuthError({ message }: { message: string }): React.JSX.Element {
  return (
    <Alert variant="destructive">
      <AlertCircle />
      <AlertDescription className="text-foreground">{message}</AlertDescription>
    </Alert>
  );
}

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
      rememberPendingAuthMethod(provider);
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
      rememberPendingAuthMethod("email");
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
      <Card className="w-full">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
            <Mail className="h-[18px] w-[18px]" />
          </span>
          <p className="label-mono text-muted-foreground/80">Check your inbox</p>
          <CardTitle className="text-2xl tracking-[-0.025em]">Enter verification code</CardTitle>
          <CardDescription>
            We sent a 6-digit code to <strong>{email}</strong>
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleVerifyCode} className="space-y-4">
            {errorMessage && <AuthError message={errorMessage} />}

            <div className="space-y-2">
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                aria-label="Verification code"
                autoComplete="one-time-code"
                className="h-12 text-center font-mono text-2xl tracking-[0.5em]"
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
    <Card className="w-full">
      <CardHeader className="items-center text-center">
        <p className="label-mono text-muted-foreground/80">Sign in</p>
        <CardTitle className="text-2xl tracking-[-0.025em]">Welcome back</CardTitle>
        <CardDescription>Sign in to your account</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {errorMessage && <AuthError message={errorMessage} />}

        <OAuthSignInButtons
          onSelect={(provider) => void handleProviderSignIn(provider)}
          disabled={isLoading || isRedirecting}
        />

        <form onSubmit={handleSendCode} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="otp-email" className="text-sm font-medium text-foreground">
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
          <Link
            href="/signup"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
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
      <AuthShell>
        <div role="status" aria-label="Loading" className="terminal-card space-y-5 rounded-2xl p-6">
          <div className="flex flex-col items-center gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </AuthShell>
    );
  }

  // Already authenticated, redirecting
  if (isAuthenticated) {
    return null;
  }

  if (!activeBackend) {
    return (
      <AuthShell>
        <BackendUnavailable />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <LoginForm />
    </AuthShell>
  );
}
