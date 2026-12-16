import { useState, useEffect, useRef, useCallback } from "react";
import type { Id } from "@answel/convex/dataModel";
import { generateSessionId } from "../utils/session";
import { detectDevice } from "../utils/device";
import type { UserIdentification } from "../main";
import { useWidgetMutation, widgetMutationRef } from "../lib/convex/hooks";
import { getErrorCode, getErrorMessage } from "@answel/web-shared";
import { setDestroySessionCallback } from "../lib/sessionBridge";
import { buildCustomAttributesPatch } from "../utils/customAttributes";

interface UseWidgetSessionOptions {
  activeWorkspaceId: string | undefined;
  userInfo: UserIdentification | undefined;
  workspaceValidation: unknown;
  isOpen: boolean;
  onboardingVerificationToken?: string;
  verificationToken?: string;
  clientVersion?: string;
  clientIdentifier?: string;
}

type BootSessionResult = {
  visitor?: { _id: Id<"visitors"> } | null;
  sessionToken: string;
  expiresAt: number;
} | null;

type RefreshSessionResult = {
  sessionToken: string;
  expiresAt: number;
};

type HostedOnboardingVerificationResult = {
  accepted: boolean;
};

/**
 * Boot refusals that the same call will get again: the session stays down until the workspace or
 * the visitor's identity changes. Anything else (network, server) is retried with a backoff.
 */
const DEFINITIVE_BOOT_ERROR_CODES = new Set([
  "PERMISSION_DENIED",
  "NOT_FOUND",
  "NOT_AUTHENTICATED",
  "INVALID_INPUT",
  "WORKSPACE_READ_ONLY",
]);

/**
 * Same visitor identity for the boot: identify() builds a new object on each call, so a refusal
 * is kept until the identity itself changes, not its object (#469).
 */
function isSameIdentity(
  a: UserIdentification | undefined,
  b: UserIdentification | undefined
): boolean {
  return a?.userId === b?.userId && a?.email === b?.email && a?.userHash === b?.userHash;
}

export const BOOT_RETRY_BASE_DELAY_MS = 1_000;
export const BOOT_RETRY_MAX_DELAY_MS = 60_000;

export function bootRetryDelay(attempt: number): number {
  return Math.min(BOOT_RETRY_BASE_DELAY_MS * 2 ** attempt, BOOT_RETRY_MAX_DELAY_MS);
}

export type WidgetBootError = {
  code: string;
  message: string;
};

type BootBlock = WidgetBootError & {
  workspaceId: string;
  userInfo: UserIdentification | undefined;
};

const bootWidgetSessionMutationRef = widgetMutationRef<Record<string, unknown>, BootSessionResult>(
  "widgetSessions:boot"
);

const refreshWidgetSessionMutationRef = widgetMutationRef<
  { sessionToken: string },
  RefreshSessionResult
>("widgetSessions:refresh");

const revokeWidgetSessionMutationRef = widgetMutationRef<
  { sessionToken: string },
  { success: boolean }
>("widgetSessions:revoke");

const visitorHeartbeatMutationRef = widgetMutationRef<
  { visitorId: Id<"visitors">; sessionToken?: string; origin: string },
  null
>("visitors:heartbeat");

const recordHostedOnboardingVerificationEventMutationRef = widgetMutationRef<
  { workspaceId: Id<"workspaces">; token: string; origin: string; currentUrl: string },
  HostedOnboardingVerificationResult
>("workspaces:recordHostedOnboardingVerificationEvent");

export function useWidgetSession({
  activeWorkspaceId,
  userInfo,
  workspaceValidation,
  isOpen,
  onboardingVerificationToken,
  verificationToken,
  clientVersion,
  clientIdentifier,
}: UseWidgetSessionOptions) {
  const [sessionId] = useState(generateSessionId);
  const [visitorId, setVisitorId] = useState<Id<"visitors"> | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const sessionExpiresAtRef = useRef<number | null>(null);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializingSessionRef = useRef(false);
  // Set after a definitive refusal: no new boot for the same workspace and identity (#469)
  const [bootBlock, setBootBlock] = useState<BootBlock | null>(null);
  // Bumped by the backoff timer to boot again after a transient failure
  const [bootRetryTick, setBootRetryTick] = useState(0);
  const bootRetryAttemptRef = useRef(0);
  const bootRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const destroyedRef = useRef(false);
  const visitorIdRef = useRef<Id<"visitors"> | null>(null);
  visitorIdRef.current = visitorId;

  const bootSession = useWidgetMutation(bootWidgetSessionMutationRef);
  const refreshSession = useWidgetMutation(refreshWidgetSessionMutationRef);
  const revokeSession = useWidgetMutation(revokeWidgetSessionMutationRef);
  const heartbeatMutation = useWidgetMutation(visitorHeartbeatMutationRef);
  const recordHostedOnboardingVerificationEvent = useWidgetMutation(
    recordHostedOnboardingVerificationEventMutationRef
  );
  const lastRecordedVerificationTokenRef = useRef<string | null>(null);
  const resolvedVerificationToken = onboardingVerificationToken ?? verificationToken;
  // The boot only needs to know that the workspace exists. Its query result is a new object on
  // each HTTP refetch, and depending on it re-ran the boot in a loop after a refusal (#469).
  const workspaceReady = workspaceValidation !== undefined && workspaceValidation !== null;
  const activeBootBlock =
    bootBlock &&
    bootBlock.workspaceId === activeWorkspaceId &&
    isSameIdentity(bootBlock.userInfo, userInfo)
      ? bootBlock
      : null;

  // Schedule a session token refresh when <25% lifetime remains
  const scheduleTokenRefresh = useCallback(
    (token: string, expiresAt: number) => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
      const lifetime = expiresAt - Date.now();
      const refreshAt = lifetime * 0.75; // Refresh when 75% of lifetime has elapsed (25% remaining)
      if (refreshAt <= 0) return;

      refreshTimerRef.current = setTimeout(async () => {
        try {
          const result = await refreshSession({ sessionToken: token });
          if (!isMountedRef.current || destroyedRef.current) {
            revokeSession({ sessionToken: result.sessionToken }).catch(() => {});
            return;
          }
          setSessionToken(result.sessionToken);
          sessionTokenRef.current = result.sessionToken;
          sessionExpiresAtRef.current = result.expiresAt;
          scheduleTokenRefresh(result.sessionToken, result.expiresAt);
        } catch (error) {
          if (!isMountedRef.current || destroyedRef.current) {
            return;
          }
          const msg = getErrorMessage(error, "");
          if (msg.includes("expired") || msg.includes("Invalid")) {
            // Session expired during refresh — trigger re-boot
            setSessionToken(null);
            sessionTokenRef.current = null;
            sessionExpiresAtRef.current = null;
            setVisitorId(null);
          }
          console.error("[answel widget] Session refresh failed:", error);
        }
      }, refreshAt);
    },
    [refreshSession, revokeSession]
  );

  // Track mount lifetime and register teardown for AnswelWidget.destroy()
  useEffect(() => {
    isMountedRef.current = true;
    const handleDestroySession = () => {
      destroyedRef.current = true;
      if (bootRetryTimerRef.current) {
        clearTimeout(bootRetryTimerRef.current);
        bootRetryTimerRef.current = null;
      }
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      const token = sessionTokenRef.current;
      sessionTokenRef.current = null;
      sessionExpiresAtRef.current = null;
      visitorIdRef.current = null;
      if (token) {
        revokeSession({ sessionToken: token }).catch(() => {});
      }
    };
    setDestroySessionCallback(handleDestroySession);

    return () => {
      isMountedRef.current = false;
      setDestroySessionCallback(null);
      if (bootRetryTimerRef.current) {
        clearTimeout(bootRetryTimerRef.current);
        bootRetryTimerRef.current = null;
      }
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [revokeSession]);

  // Boot session as soon as workspace context is ready.
  // This allows outbounds/surveys/tooltips to appear even when the launcher is closed.
  useEffect(() => {
    async function initChat() {
      try {
        // Require workspaceId - don't fall back to default
        if (!activeWorkspaceId) {
          return;
        }

        // Wait until the workspace is known to exist (a missing one is reported by validation)
        if (!workspaceReady) {
          return;
        }

        const workspaceId = activeWorkspaceId as Id<"workspaces">;

        const device = detectDevice();

        const customAttributes = buildCustomAttributesPatch(userInfo);

        // Use boot flow to get a signed session token
        const bootResult = await bootSession({
          workspaceId,
          sessionId,
          email: userInfo?.email,
          name: userInfo?.name,
          externalUserId: userInfo?.userId,
          userHash: userInfo?.userHash,
          device,
          referrer: document.referrer || undefined,
          currentUrl: window.location.href,
          ...(customAttributes ? { customAttributes } : {}),
          origin: window.location.origin,
          clientType: "web_widget",
          clientVersion,
          clientIdentifier,
        });
        bootRetryAttemptRef.current = 0;
        if (!bootResult?.visitor) return;

        if (!isMountedRef.current || destroyedRef.current) {
          revokeSession({ sessionToken: bootResult.sessionToken }).catch(() => {});
          return;
        }

        setVisitorId(bootResult.visitor._id);
        setSessionToken(bootResult.sessionToken);
        sessionTokenRef.current = bootResult.sessionToken;
        sessionExpiresAtRef.current = bootResult.expiresAt;

        if (resolvedVerificationToken) {
          const verificationKey = `${workspaceId}:${resolvedVerificationToken}`;
          if (lastRecordedVerificationTokenRef.current !== verificationKey) {
            try {
              const verificationResult = await recordHostedOnboardingVerificationEvent({
                workspaceId,
                token: resolvedVerificationToken,
                origin: window.location.origin,
                currentUrl: window.location.href,
              });

              if (verificationResult.accepted) {
                lastRecordedVerificationTokenRef.current = verificationKey;
              }
            } catch (verificationError) {
              console.warn(
                "[answel widget] Could not record onboarding verification event:",
                verificationError
              );
            }
          }
        }

        // Schedule automatic token refresh
        scheduleTokenRefresh(bootResult.sessionToken, bootResult.expiresAt);
      } catch (error) {
        if (!isMountedRef.current || destroyedRef.current || !activeWorkspaceId) {
          return;
        }
        const code = getErrorCode(error);
        if (code && DEFINITIVE_BOOT_ERROR_CODES.has(code)) {
          const message = getErrorMessage(error, code);
          // An origin refusal is reported once by the widget shell, which also hides the widget
          if (code !== "PERMISSION_DENIED") {
            console.warn(`[answel widget] Widget session refused: ${message}`);
          }
          setBootBlock({ code, message, workspaceId: activeWorkspaceId, userInfo });
          return;
        }
        const delay = bootRetryDelay(bootRetryAttemptRef.current);
        bootRetryAttemptRef.current += 1;
        console.warn(
          `[answel widget] Could not start the widget session, retrying in ${Math.round(delay / 1000)}s:`,
          error
        );
        if (bootRetryTimerRef.current) {
          clearTimeout(bootRetryTimerRef.current);
        }
        bootRetryTimerRef.current = setTimeout(() => {
          bootRetryTimerRef.current = null;
          setBootRetryTick((tick) => tick + 1);
        }, delay);
      }
    }

    if (activeBootBlock || bootRetryTimerRef.current) {
      return;
    }
    if (!visitorId && !initializingSessionRef.current) {
      initializingSessionRef.current = true;
      initChat().finally(() => {
        initializingSessionRef.current = false;
      });
    }
  }, [
    visitorId,
    sessionId,
    userInfo,
    activeWorkspaceId,
    workspaceReady,
    activeBootBlock,
    bootRetryTick,
    onboardingVerificationToken,
    verificationToken,
    resolvedVerificationToken,
    clientVersion,
    clientIdentifier,
    bootSession,
    recordHostedOnboardingVerificationEvent,
    revokeSession,
    scheduleTokenRefresh,
  ]);

  // Heartbeat for presence tracking
  useEffect(() => {
    if (!visitorId || !isOpen) return;

    // Send initial heartbeat
    heartbeatMutation({
      visitorId,
      sessionToken: sessionTokenRef.current ?? undefined,
      origin: window.location.origin,
    }).catch(console.error);

    // Send heartbeat every 30 seconds
    const interval = setInterval(() => {
      heartbeatMutation({
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
        origin: window.location.origin,
      }).catch(console.error);
    }, 30000);

    // Send heartbeat on window focus
    const handleFocus = () => {
      heartbeatMutation({
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
        origin: window.location.origin,
      }).catch(console.error);
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [visitorId, isOpen, heartbeatMutation]);

  return {
    sessionId,
    visitorId,
    setVisitorId,
    visitorIdRef,
    sessionToken,
    sessionTokenRef,
    bootError: activeBootBlock
      ? { code: activeBootBlock.code, message: activeBootBlock.message }
      : null,
  };
}
