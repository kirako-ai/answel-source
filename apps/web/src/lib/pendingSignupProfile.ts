// Name and workspace name typed on the sign-up page, kept in this browser until the new account
// has saved them (auth:completeSignupProfile). Kept across a reload, or a visit to another page
// of the app, so the details are not lost if the sign-up page is left before they are saved.

const PENDING_SIGNUP_PROFILE_KEY = "answel_pending_signup_profile";
// An e-mail code is valid for 10 minutes: a day leaves time to come back, then it is dropped.
const PENDING_SIGNUP_PROFILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type PendingSignupProfile = {
  /** Normalized address of the account the details belong to. */
  email: string;
  name: string;
  workspaceName: string;
};

type StoredPendingSignupProfile = PendingSignupProfile & { savedAt: number };

export function normalizeSignupEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function savePendingSignupProfile(profile: PendingSignupProfile): void {
  const stored: StoredPendingSignupProfile = {
    email: normalizeSignupEmail(profile.email),
    name: profile.name,
    workspaceName: profile.workspaceName,
    savedAt: Date.now(),
  };
  try {
    localStorage.setItem(PENDING_SIGNUP_PROFILE_KEY, JSON.stringify(stored));
  } catch {
    // Storage unavailable: the sign-up page still saves the details while it stays open
  }
}

/** The details waiting for this account, or null. */
export function readPendingSignupProfile(email: string): PendingSignupProfile | null {
  let stored: Partial<StoredPendingSignupProfile> | null = null;
  try {
    const raw = localStorage.getItem(PENDING_SIGNUP_PROFILE_KEY);
    stored = raw ? (JSON.parse(raw) as Partial<StoredPendingSignupProfile>) : null;
  } catch {
    return null;
  }
  if (
    !stored ||
    typeof stored.email !== "string" ||
    typeof stored.savedAt !== "number" ||
    Date.now() - stored.savedAt > PENDING_SIGNUP_PROFILE_MAX_AGE_MS
  ) {
    return null;
  }
  if (stored.email !== normalizeSignupEmail(email)) {
    return null;
  }
  return {
    email: stored.email,
    name: typeof stored.name === "string" ? stored.name : "",
    workspaceName: typeof stored.workspaceName === "string" ? stored.workspaceName : "",
  };
}

export function clearPendingSignupProfile(): void {
  try {
    localStorage.removeItem(PENDING_SIGNUP_PROFILE_KEY);
  } catch {
    // Nothing stored
  }
}
