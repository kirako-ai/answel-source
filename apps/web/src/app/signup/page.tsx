"use client";

import { useEffect, useState } from "react";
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
import {
  mapOAuthSignInError,
  mapOtpSendError,
  mapOtpVerifyError,
  getPostAuthPath,
  withAuthRequestTimeout,
  type AuthUiError,
} from "@/lib/authUi";
import { Mail } from "lucide-react";

type EmailCodeStep = "details" | "code";

function SignupForm() {
  const router = useRouter();
  const auth = useAuthOptional();
  const { sendOTPCode, loginWithOTP, completeSignupProfile, signInWithProvider } = auth ?? {
    sendOTPCode: async () => {},
    loginWithOTP: async () => {},
    completeSignupProfile: async () => {},
    signInWithProvider: async () => {},
  };
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [error, setError] = useState<AuthUiError | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [emailCodeStep, setEmailCodeStep] = useState<EmailCodeStep>("details");
  // Name and workspace name to save once the new session is active on the server.
  const [pendingProfile, setPendingProfile] = useState<{
    email: string;
    name: string;
    workspaceName: string;
  } | null>(null);
  const sessionEmail = auth?.user?.email?.trim().toLowerCase() ?? null;

  // The code sign-in resolves before the Convex client sends the new session token, so the
  // profile is saved only once the user query sees the new account's session. Checking the
  // e-mail, not just isAuthenticated, keeps an account already signed in on this browser
  // from receiving the new account's profile.
  useEffect(() => {
    if (!pendingProfile || sessionEmail !== pendingProfile.email) {
      return;
    }
    const profile = pendingProfile;
    setPendingProfile(null);
    void (async () => {
      try {
        await completeSignupProfile(profile.name, profile.workspaceName);
        router.push(getPostAuthPath());
      } catch (err) {
        setError(mapOtpVerifyError(err));
        setIsLoading(false);
      }
    })();
  }, [pendingProfile, sessionEmail, completeSignupProfile, router]);

  const resetOtpState = () => {
    setEmailCodeStep("details");
    setOtpCode("");
  };

  // The account and its default workspace are created on the server when the provider returns.
  const handleProviderSignUp = async (provider: OAuthProvider) => {
    if (isLoading || isRedirecting) {
      return;
    }

    setError(null);
    setIsRedirecting(true);

    try {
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

    if (!name.trim() || !email.trim()) {
      setError({
        code: "generic",
        message: "Name and email are required to sign up with an email code.",
      });
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      await withAuthRequestTimeout(() => sendOTPCode(email));
      setEmailCodeStep("code");
      setOtpCode("");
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

    if (!name.trim() || !email.trim() || otpCode.trim().length !== 6) {
      setError({
        code: "generic",
        message: "Enter name, email, and a valid 6-digit verification code.",
      });
      return;
    }

    setError(null);
    setIsLoading(true);
    try {
      await withAuthRequestTimeout(() => loginWithOTP(email, otpCode.trim()));
      setPendingProfile({ email: email.trim().toLowerCase(), name, workspaceName });
    } catch (err) {
      setError(mapOtpVerifyError(err));
      setIsLoading(false);
    }
  };

  const errorMessage = error?.message;

  if (emailCodeStep === "code") {
    return (
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mb-4">
            <Mail className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl">Verify your email</CardTitle>
          <CardDescription>
            Enter the 6-digit code sent to <strong>{email}</strong>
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
              Name: <strong>{name}</strong>
              {workspaceName.trim() ? (
                <>
                  {" "}
                  • Workspace: <strong>{workspaceName.trim()}</strong>
                </>
              ) : null}
            </p>

            <Button
              type="submit"
              className="w-full"
              disabled={isLoading || otpCode.trim().length !== 6}
            >
              {isLoading ? "Verifying..." : "Verify & Create Account"}
            </Button>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setError(null);
                  resetOtpState();
                }}
              >
                Back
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

          <div className="mt-4 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="text-primary hover:underline">
              Sign in
            </Link>
          </div>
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
        <CardDescription>Create your account</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {errorMessage && (
          <div className="p-3 text-sm text-red-600 bg-red-50 rounded-md">{errorMessage}</div>
        )}

        <OAuthSignInButtons
          onSelect={(provider) => void handleProviderSignUp(provider)}
          disabled={isLoading || isRedirecting}
        />

        <form onSubmit={handleSendCode} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="name" className="text-sm font-medium">
              Name
            </label>
            <Input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              required
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium">
              Email
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="workspace-name" className="text-sm font-medium">
              Workspace name (optional)
            </label>
            <Input
              id="workspace-name"
              type="text"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              placeholder="Acme Support"
            />
          </div>

          <p className="text-sm text-muted-foreground">
            We&apos;ll send a 6-digit verification code to create your account.
          </p>

          <Button type="submit" className="w-full" disabled={isLoading || isRedirecting}>
            {isLoading ? "Sending..." : "Send verification code"}
          </Button>
        </form>

        <div className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="text-primary hover:underline">
            Sign in
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function SignupPage() {
  const { activeBackend } = useBackend();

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
      <SignupForm />
    </div>
  );
}
