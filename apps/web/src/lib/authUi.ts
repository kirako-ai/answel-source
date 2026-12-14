import { getErrorMessage } from "@answel/web-shared";

export const AUTH_REQUEST_TIMEOUT_MS = 15_000;

const AUTH_REQUEST_TIMEOUT_CODE = "AUTH_REQUEST_TIMEOUT";

const INVALID_OTP_PATTERNS = [
  "invalid verification code",
  "invalid code",
  "code is invalid",
  "expired",
];

export type AuthUiErrorCode = "timeout" | "invalid_code" | "generic";

export type AuthUiError = {
  code: AuthUiErrorCode;
  message: string;
};

function toErrorMessage(error: unknown): string {
  if (error instanceof Error && "data" in error) {
    return getErrorMessage(error, error.message);
  }
  if (error instanceof Error && typeof error.message === "string") {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  return "";
}

function isTimeoutError(error: unknown): boolean {
  return toErrorMessage(error) === AUTH_REQUEST_TIMEOUT_CODE;
}

function containsAnyPattern(value: string, patterns: string[]): boolean {
  return patterns.some((pattern) => value.includes(pattern));
}

export async function withAuthRequestTimeout<T>(
  request: () => Promise<T>,
  timeoutMs: number = AUTH_REQUEST_TIMEOUT_MS
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(AUTH_REQUEST_TIMEOUT_CODE));
    }, timeoutMs);
  });

  try {
    return await Promise.race([request(), timeoutPromise]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

export function mapOtpSendError(error: unknown): AuthUiError {
  if (isTimeoutError(error)) {
    return {
      code: "timeout",
      message: "Sending your verification code timed out. Please try again.",
    };
  }

  return {
    code: "generic",
    message: "We couldn't send a verification code right now. Please try again.",
  };
}

export function mapOtpVerifyError(error: unknown): AuthUiError {
  if (isTimeoutError(error)) {
    return {
      code: "timeout",
      message: "Code verification timed out. Please try again.",
    };
  }

  const normalized = toErrorMessage(error).toLowerCase();
  if (containsAnyPattern(normalized, INVALID_OTP_PATTERNS)) {
    return {
      code: "invalid_code",
      message: "That verification code is invalid or expired. Request a new one and try again.",
    };
  }

  return {
    code: "generic",
    message: "We couldn't verify that code right now. Please try again.",
  };
}

export function mapOAuthSignInError(error: unknown): AuthUiError {
  if (isTimeoutError(error)) {
    return {
      code: "timeout",
      message: "The sign-in provider is taking longer than expected. Please try again.",
    };
  }

  return {
    code: "generic",
    message: "We couldn't start sign-in with this provider. Try again or use an email code.",
  };
}

// Pages a sign-in or sign-up may return to. Anything else goes home, to avoid open redirects.
const POST_AUTH_PATHS = new Set(["/invite/accept"]);
// The OAuth consent page of an MCP client (#270), with the id of its authorization request
const OAUTH_CONSENT_PATH = /^\/oauth\/consent\?request=[0-9A-Za-z]{32}$/;

/** Where to go after signing in or up: the `next` query parameter when allowed, else home. */
export function getPostAuthPath(search: string = globalThis.location?.search ?? ""): string {
  const next = new URLSearchParams(search).get("next");
  return next && (POST_AUTH_PATHS.has(next) || OAUTH_CONSENT_PATH.test(next)) ? next : "/";
}
