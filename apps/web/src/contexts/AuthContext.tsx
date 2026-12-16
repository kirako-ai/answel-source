"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import type { Id } from "@answel/convex/dataModel";
import { getPostAuthPath } from "@/lib/authUi";
import { clearPendingSignupProfile, readPendingSignupProfile } from "@/lib/pendingSignupProfile";
import { useAuthConvex, useAuthHomeRouteConvex } from "./hooks/useAuthConvex";

export interface User {
  _id: Id<"users">;
  email: string;
  name?: string;
  avatarUrl?: string;
  image?: string;
  workspaceId: Id<"workspaces">;
  role: "owner" | "admin" | "agent" | "viewer";
  createdAt?: number;
}

export interface Workspace {
  _id: Id<"workspaces">;
  name: string;
  role: "owner" | "admin" | "agent" | "viewer";
  allowedOrigins?: string[];
  logoUrl?: string;
}

/** OAuth providers configured in Convex Auth (see packages/convex/convex/auth.ts). */
export type OAuthProvider = "google" | "github" | "apple";

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  defaultHomePath: "/onboarding" | "/inbox";
  isHomeRouteLoading: boolean;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  needsWorkspaceSelection: boolean;
  loginWithOTP: (email: string, code: string) => Promise<void>;
  sendOTPCode: (email: string) => Promise<void>;
  /** Sends the browser to the provider; signs in, or signs up, on return. */
  signInWithProvider: (provider: OAuthProvider) => Promise<void>;
  completeSignupProfile: (name: string, workspaceName?: string) => Promise<void>;
  /**
   * Saves the name and workspace name kept by the sign-up page for this account, if any
   * (lib/pendingSignupProfile). `sessionEmail` must be the address of the signed-in account.
   */
  applyPendingSignupProfile: (sessionEmail: string) => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (workspaceId: Id<"workspaces">) => Promise<void>;
  selectInitialWorkspace: (workspaceId: Id<"workspaces">) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

// Last workspace chosen in this browser: the default of a new tab
const ACTIVE_WORKSPACE_KEY = "answel_active_workspace";
// Workspace of this tab (#431): kept across reloads of the tab, and not moved when another
// tab or session of the account picks another workspace
const TAB_WORKSPACE_KEY = "answel_tab_workspace";

function readStoredWorkspaceId(storage: Storage, key: string): string | null {
  try {
    const stored = storage.getItem(key);
    if (!stored) {
      return null;
    }
    return (JSON.parse(stored) as { _id?: string })._id ?? null;
  } catch {
    return null;
  }
}

function rememberWorkspace(workspaceId: string) {
  const value = JSON.stringify({ _id: workspaceId });
  try {
    sessionStorage.setItem(TAB_WORKSPACE_KEY, value);
  } catch {
    // Storage unavailable: the tab falls back to the last choice of the browser
  }
  localStorage.setItem(ACTIVE_WORKSPACE_KEY, value);
}

function forgetWorkspace() {
  try {
    sessionStorage.removeItem(TAB_WORKSPACE_KEY);
  } catch {
    // Nothing stored
  }
  localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [needsWorkspaceSelection, setNeedsWorkspaceSelection] = useState(false);

  // Convex Auth hooks
  const { signIn: convexSignIn, signOut: convexSignOut } = useAuthActions();
  // Session token of this tab, read when signing in (not a render dependency)
  const sessionToken = useAuthToken();
  const sessionTokenRef = useRef(sessionToken);
  sessionTokenRef.current = sessionToken;
  const { completeSignupProfileMutation, convexAuthUser, switchWorkspaceMutation } =
    useAuthConvex();

  // Derive state from query
  const user = useMemo(() => (convexAuthUser?.user as User | null) ?? null, [convexAuthUser]);
  const workspaces = useMemo(
    () => (convexAuthUser?.workspaces ?? []) as Workspace[],
    [convexAuthUser]
  );
  const isLoading = convexAuthUser === undefined;
  const isAuthenticated = !!user;
  const workspaceForHomeRouting =
    activeWorkspace ?? workspaces.find((workspace) => workspace._id === user?.workspaceId) ?? null;
  const workspaceIdForHomeRouting = workspaceForHomeRouting?._id ?? user?.workspaceId ?? null;
  const isAdminForHomeRouting =
    workspaceForHomeRouting?.role === "owner" || workspaceForHomeRouting?.role === "admin";
  const { hostedOnboardingState, myPermissions } = useAuthHomeRouteConvex(
    isAdminForHomeRouting ? workspaceIdForHomeRouting : null
  );
  const canManageSetup =
    isAdminForHomeRouting && (myPermissions?.includes("settings.workspace") ?? false);
  const isHomeRouteLoading =
    isAuthenticated &&
    isAdminForHomeRouting &&
    !!workspaceIdForHomeRouting &&
    (hostedOnboardingState === undefined || myPermissions === undefined);
  const defaultHomePath: "/onboarding" | "/inbox" =
    canManageSetup && hostedOnboardingState && !hostedOnboardingState.isWidgetVerified
      ? "/onboarding"
      : "/inbox";

  const restoreStoredWorkspace = useCallback((): Workspace | null => {
    const storedIds = [
      readStoredWorkspaceId(sessionStorage, TAB_WORKSPACE_KEY),
      readStoredWorkspaceId(localStorage, ACTIVE_WORKSPACE_KEY),
    ];
    for (const id of storedIds) {
      const workspace = id ? workspaces.find((candidate) => candidate._id === id) : undefined;
      if (workspace) {
        return workspace;
      }
    }
    return null;
  }, [workspaces]);

  // Handle workspace selection when user data loads
  useEffect(() => {
    if (convexAuthUser && workspaces.length > 0) {
      // The account data changes when another tab or session switches workspace (#431): this
      // tab keeps its workspace as long as the account is still a member of it
      const current = activeWorkspace
        ? workspaces.find((workspace) => workspace._id === activeWorkspace._id)
        : undefined;
      if (current) {
        if (current !== activeWorkspace) {
          setActiveWorkspace(current);
        }
        return;
      }

      // Try to restore this tab's workspace, then the browser's last choice
      const restoredWorkspace = restoreStoredWorkspace();
      if (restoredWorkspace) {
        setActiveWorkspace(restoredWorkspace);
        setNeedsWorkspaceSelection(false);
        return;
      }

      // Default to first workspace or show selection
      if (workspaces.length === 1) {
        setActiveWorkspace(workspaces[0]);
        rememberWorkspace(workspaces[0]._id);
        setNeedsWorkspaceSelection(false);
      } else {
        setActiveWorkspace(null);
        setNeedsWorkspaceSelection(true);
      }
    } else if (convexAuthUser === null) {
      // Not authenticated
      setActiveWorkspace(null);
      setNeedsWorkspaceSelection(false);
    }
  }, [activeWorkspace, convexAuthUser, restoreStoredWorkspace, workspaces]);

  const loginWithOTP = useCallback(
    async (email: string, code: string) => {
      // A session already open in this tab (another account, #64) is closed first. Otherwise
      // the new session token is stored but the Convex client keeps sending the old one, since
      // its auth is only reset when the tab goes from signed out to signed in: the page then
      // waits for the new account until the old token expires.
      if (sessionTokenRef.current !== null) {
        await convexSignOut();
      }
      await convexSignIn("resend-otp", { email, code });
    },
    [convexSignIn, convexSignOut]
  );

  const sendOTPCode = useCallback(
    async (email: string) => {
      await convexSignIn("resend-otp", { email });
    },
    [convexSignIn]
  );

  const signInWithProvider = useCallback(
    async (provider: OAuthProvider) => {
      // Relative path: Convex Auth resolves it against SITE_URL and returns here with `?code=`.
      await convexSignIn(provider, { redirectTo: getPostAuthPath() });
    },
    [convexSignIn]
  );

  const completeSignupProfile = useCallback(
    async (name: string, workspaceName?: string) => {
      const normalizedName = name.trim();
      const normalizedWorkspaceName = workspaceName?.trim();
      const payload: { name?: string; workspaceName?: string } = {};

      if (normalizedName) {
        payload.name = normalizedName;
      }
      if (normalizedWorkspaceName && normalizedWorkspaceName.length > 0) {
        payload.workspaceName = normalizedWorkspaceName;
      }

      if (Object.keys(payload).length === 0) {
        return;
      }

      await completeSignupProfileMutation(payload);
    },
    [completeSignupProfileMutation]
  );

  const pendingProfileRequest = useRef<{ email: string; promise: Promise<void> } | null>(null);
  const applyPendingSignupProfile = useCallback(
    (sessionEmail: string): Promise<void> => {
      const inFlight = pendingProfileRequest.current;
      if (inFlight && inFlight.email === sessionEmail) {
        return inFlight.promise;
      }
      const profile = readPendingSignupProfile(sessionEmail);
      if (!profile) {
        return Promise.resolve();
      }
      const promise = completeSignupProfile(profile.name, profile.workspaceName)
        .then(() => {
          clearPendingSignupProfile();
        })
        .finally(() => {
          pendingProfileRequest.current = null;
        });
      pendingProfileRequest.current = { email: sessionEmail, promise };
      return promise;
    },
    [completeSignupProfile]
  );

  // Details typed at sign-up are saved as soon as their account is signed in, on any page:
  // also after a reload, or if the sign-up page was left before saving them.
  const sessionEmail = user?.email;
  useEffect(() => {
    if (!sessionEmail) {
      return;
    }
    applyPendingSignupProfile(sessionEmail).catch(() => {
      // Kept in storage: tried again on the next load
    });
  }, [applyPendingSignupProfile, sessionEmail]);

  const logout = useCallback(async () => {
    await convexSignOut();
    forgetWorkspace();
    setActiveWorkspace(null);
    setNeedsWorkspaceSelection(false);
  }, [convexSignOut]);

  const switchWorkspace = useCallback(
    async (workspaceId: Id<"workspaces">) => {
      await switchWorkspaceMutation({ workspaceId });

      const workspace = workspaces.find((w) => w._id === workspaceId);
      rememberWorkspace(workspaceId);
      if (workspace) {
        setActiveWorkspace(workspace);
      }
    },
    [workspaces, switchWorkspaceMutation]
  );

  const selectInitialWorkspace = useCallback(
    (workspaceId: Id<"workspaces">) => {
      const workspace = workspaces.find((w) => w._id === workspaceId);
      if (workspace) {
        rememberWorkspace(workspace._id);
        setActiveWorkspace(workspace);
        setNeedsWorkspaceSelection(false);
      }
    },
    [workspaces]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated,
        defaultHomePath,
        isHomeRouteLoading,
        workspaces,
        activeWorkspace,
        needsWorkspaceSelection,
        loginWithOTP,
        sendOTPCode,
        signInWithProvider,
        completeSignupProfile,
        applyPendingSignupProfile,
        logout,
        switchWorkspace,
        selectInitialWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

export function useAuthOptional() {
  return useContext(AuthContext);
}
