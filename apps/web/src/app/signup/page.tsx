"use client";

import { useEffect, useState } from "react";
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
  AUTH_REQUEST_TIMEOUT_MS,
  type AuthUiError,
} from "@/lib/authUi";
import { normalizeSignupEmail, savePendingSignupProfile } from "@/lib/pendingSignupProfile";
import { AlertCircle, Mail } from "lucide-react";
import { readInvitationToken, useInvitationPreview } from "@/app/invite/useInvitationPreview";
import { rememberPendingAuthMethod } from "@/lib/analytics";
import { AppCookieSettingsLink } from "@/components/ConsentBanner";

type EmailCodeStep = "details" | "code";

const INVITE_ACCEPT_PATH = "/invite/accept";
const TERMS_OF_SERVICE_URL = "https://answel.com/terms";
const PRIVACY_POLICY_URL = "https://answel.com/privacy";

type InvitationLink = {
  /** The secret of the e-mail link, which alone may reveal the inviting workspace (#380). */
  token: string | null;
  /** The invited address of an older link (no secret): prefilled, nothing looked up. */
  email: string;
};

/** The invitation this sign-up comes from, or null for an ordinary sign-up. */
function readInvitationLink(search: string): InvitationLink | null {
  const token = readInvitationToken(search);
  if (!token && getPostAuthPath(search) !== INVITE_ACCEPT_PATH) {
    return null;
  }
  return { token, email: new URLSearchParams(search).get("email")?.trim() ?? "" };
}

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

function SignupLegalNotice(): React.JSX.Element {
  return (
    <p className="text-center text-xs leading-relaxed text-muted-foreground">
      By continuing, you agree to the{" "}
      <a
        href={TERMS_OF_SERVICE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-4 transition-colors hover:text-foreground"
      >
        Terms of Service
      </a>{" "}
      and{" "}
      <a
        href={PRIVACY_POLICY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-4 transition-colors hover:text-foreground"
      >
        Privacy Policy
      </a>
      .
    </p>
  );
}

function SignupForm() {
  const router = useRouter();
  const auth = useAuthOptional();
  const { sendOTPCode, loginWithOTP, applyPendingSignupProfile, signInWithProvider } = auth ?? {
    sendOTPCode: async () => {},
    loginWithOTP: async () => {},
    applyPendingSignupProfile: async () => {},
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
  const [invitationLink, setInvitationLink] = useState<InvitationLink | null>(null);
  const invitation = useInvitationPreview(invitationLink?.token ?? null);
  // The address the invitation was sent to: the account must use it to join.
  const invitedEmail = invitation?.email ?? (invitationLink?.email || null);
  // Address of the account just signed in with the code, until its session is active here.
  const [awaitingSessionEmail, setAwaitingSessionEmail] = useState<string | null>(null);
  const sessionEmail = auth?.user?.email ? normalizeSignupEmail(auth.user.email) : null;

  // Read once in the browser: the static page is rendered without a query string.
  useEffect(() => {
    setInvitationLink(readInvitationLink(window.location.search));
  }, []);

  useEffect(() => {
    if (invitedEmail) {
      setEmail(invitedEmail);
    }
  }, [invitedEmail]);

  // The code sign-in resolves before the Convex client sends the new session token, so the
  // profile is saved only once the user query sees the new account's session. Checking the
  // e-mail, not just isAuthenticated, keeps an account already signed in on this browser
  // from receiving the new account's profile. Should the session not show up here in time,
  // a full load picks it up from storage, and the profile is saved there (AuthContext).
  useEffect(() => {
    if (!awaitingSessionEmail) {
      return;
    }
    if (sessionEmail !== awaitingSessionEmail) {
      const fallback = setTimeout(() => {
        window.location.assign(getPostAuthPath());
      }, AUTH_REQUEST_TIMEOUT_MS);
      return () => clearTimeout(fallback);
    }
    setAwaitingSessionEmail(null);
    void (async () => {
      try {
        await applyPendingSignupProfile(sessionEmail);
        router.push(getPostAuthPath());
      } catch (err) {
        setError(mapOtpVerifyError(err));
        setIsLoading(false);
      }
    })();
  }, [awaitingSessionEmail, sessionEmail, applyPendingSignupProfile, router]);

  const resetOtpState = () => {
    setEmailCodeStep("details");
    setOtpCode("");
  };

  // The account (and, unless an invitation waits for its address, its own workspace) is
  // created on the server when the provider returns.
  const handleProviderSignUp = async (provider: OAuthProvider) => {
    if (isLoading || isRedirecting) {
      return;
    }

    setError(null);
    setIsRedirecting(true);

    try {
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
    // Kept until saved on the new account, even if this page is reloaded or left meanwhile
    savePendingSignupProfile({
      email,
      name,
      // An invited account joins the inviting workspace: no workspace of its own to name
      workspaceName: invitationLink ? "" : workspaceName,
    });
    try {
      rememberPendingAuthMethod("email");
      await withAuthRequestTimeout(() => loginWithOTP(email, otpCode.trim()));
      setAwaitingSessionEmail(normalizeSignupEmail(email));
    } catch (err) {
      setError(mapOtpVerifyError(err));
      setIsLoading(false);
    }
  };

  const errorMessage = error?.message;
  const loginHref = invitationLink
    ? `/login?next=${encodeURIComponent(INVITE_ACCEPT_PATH)}`
    : "/login";
  const invitationLinkExpired = Boolean(invitationLink?.token) && invitation === null;

  if (emailCodeStep === "code") {
    return (
      <Card className="w-full">
        <CardHeader className="items-center text-center">
          <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface-2/80 text-muted-foreground shadow-[inset_0_1px_0_var(--card-highlight)]">
            <Mail className="h-[18px] w-[18px]" />
          </span>
          <p className="label-mono text-muted-foreground/80">Check your inbox</p>
          <CardTitle className="text-2xl tracking-[-0.025em]">Verify your email</CardTitle>
          <CardDescription>
            Enter the 6-digit code sent to <strong>{email}</strong>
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

            <SignupLegalNotice />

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
            <Link
              href={loginHref}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full">
      <CardHeader className="items-center text-center">
        <p className="label-mono text-muted-foreground/80">
          {invitationLink ? "Invitation" : "Get started"}
        </p>
        <CardTitle className="text-2xl tracking-[-0.025em]">
          {invitation
            ? `Join ${invitation.workspaceName}`
            : invitationLink
              ? "Join your team"
              : "Create your account"}
        </CardTitle>
        <CardDescription>
          {invitation ? (
            <>
              {invitation.inviterName ? (
                <>
                  <strong>{invitation.inviterName}</strong> invited you to{" "}
                </>
              ) : (
                <>You&apos;re invited to </>
              )}
              <strong>{invitation.workspaceName}</strong>. Create your account to join.
            </>
          ) : invitationLink ? (
            "Create your account, then accept the invitation."
          ) : (
            "Set up your answel workspace in a minute."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {invitationLinkExpired && (
          <AuthError message="This invitation link is no longer valid. Ask your team for a new one." />
        )}
        {errorMessage && <AuthError message={errorMessage} />}

        <OAuthSignInButtons
          onSelect={(provider) => void handleProviderSignUp(provider)}
          disabled={isLoading || isRedirecting}
        />

        <form onSubmit={handleSendCode} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="name" className="text-sm font-medium text-foreground">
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
            <label htmlFor="email" className="text-sm font-medium text-foreground">
              Email
            </label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              readOnly={invitedEmail !== null}
              aria-describedby={invitedEmail ? "invited-email-hint" : undefined}
              required
            />
            {invitedEmail ? (
              <p id="invited-email-hint" className="text-xs text-muted-foreground">
                The invitation was sent to this address. Use it, or the Google, GitHub or Apple
                account with the same address, to join.
              </p>
            ) : null}
          </div>

          {invitationLink ? null : (
            <div className="space-y-2">
              <label htmlFor="workspace-name" className="text-sm font-medium text-foreground">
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
          )}

          <p className="text-sm text-muted-foreground">
            We&apos;ll send a 6-digit verification code to create your account.
          </p>

          <Button type="submit" className="w-full" disabled={isLoading || isRedirecting}>
            {isLoading ? "Sending..." : "Send verification code"}
          </Button>
        </form>

        <SignupLegalNotice />

        <div className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            href={loginHref}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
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
      <AuthShell>
        <BackendUnavailable />
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <SignupForm />
    </AuthShell>
  );
}
