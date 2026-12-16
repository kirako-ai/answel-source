import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { readPendingSignupProfile, savePendingSignupProfile } from "@/lib/pendingSignupProfile";

const {
  convexSignInMock,
  convexSignOutMock,
  authTokenRef,
  completeSignupProfileMutationMock,
  authUserRef,
  homeRouteRef,
  homeRouteMock,
} = vi.hoisted(() => ({
  convexSignInMock: vi.fn(),
  convexSignOutMock: vi.fn(),
  authTokenRef: { current: null as string | null },
  completeSignupProfileMutationMock: vi.fn(),
  authUserRef: {
    current: null as {
      user: {
        _id: string;
        email: string;
        workspaceId: string;
        role: "owner" | "admin" | "agent" | "viewer";
      } | null;
      workspaces: Array<{
        _id: string;
        name: string;
        role: "owner" | "admin" | "agent" | "viewer";
      }>;
    } | null,
  },
  homeRouteRef: {
    current: {
      hostedOnboardingState: undefined as { isWidgetVerified: boolean } | undefined,
      myPermissions: undefined as string[] | null | undefined,
    },
  },
  homeRouteMock: vi.fn(),
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: convexSignInMock, signOut: convexSignOutMock }),
  useAuthToken: () => authTokenRef.current,
}));

vi.mock("./hooks/useAuthConvex", () => ({
  useAuthConvex: () => ({
    completeSignupProfileMutation: completeSignupProfileMutationMock,
    convexAuthUser: authUserRef.current,
    switchWorkspaceMutation: vi.fn(),
  }),
  useAuthHomeRouteConvex: (workspaceId: string | null | undefined) => {
    homeRouteMock(workspaceId);
    return homeRouteRef.current;
  },
}));

import { AuthProvider, useAuth } from "./AuthContext";

function renderAuth() {
  let auth: ReturnType<typeof useAuth> | null = null;
  function Capture() {
    auth = useAuth();
    return null;
  }
  render(
    <AuthProvider>
      <Capture />
    </AuthProvider>
  );
  return () => auth!;
}

describe("AuthContext OAuth sign-in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    authUserRef.current = null;
    homeRouteRef.current = { hostedOnboardingState: undefined, myPermissions: undefined };
    convexSignInMock.mockResolvedValue({ signingIn: false });
    window.history.replaceState(null, "", "/login");
  });

  it.each(["google", "github", "apple"] as const)(
    "signs in with %s and comes back home",
    async (provider) => {
      const getAuth = renderAuth();

      await act(async () => {
        await getAuth().signInWithProvider(provider);
      });

      expect(convexSignInMock).toHaveBeenCalledWith(provider, { redirectTo: "/" });
    }
  );

  it("comes back to the invitation page when the sign-in started there", async () => {
    window.history.replaceState(null, "", "/login?next=%2Finvite%2Faccept");
    const getAuth = renderAuth();

    await act(async () => {
      await getAuth().signInWithProvider("google");
    });

    expect(convexSignInMock).toHaveBeenCalledWith("google", { redirectTo: "/invite/accept" });
  });
});

describe("AuthContext e-mail code sign-up (#64)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    authTokenRef.current = null;
    authUserRef.current = null;
    homeRouteRef.current = { hostedOnboardingState: undefined, myPermissions: undefined };
    convexSignInMock.mockResolvedValue({ signingIn: true });
    convexSignOutMock.mockResolvedValue(undefined);
    completeSignupProfileMutationMock.mockResolvedValue({ success: true });
  });

  it("closes the session already open in the tab before signing in with a code", async () => {
    authTokenRef.current = "previous-account-token";
    const calls: string[] = [];
    convexSignOutMock.mockImplementation(async () => {
      calls.push("signOut");
    });
    convexSignInMock.mockImplementation(async () => {
      calls.push("signIn");
      return { signingIn: true };
    });
    const getAuth = renderAuth();

    await act(async () => {
      await getAuth().loginWithOTP("new@example.com", "123456");
    });

    expect(calls).toEqual(["signOut", "signIn"]);
    expect(convexSignInMock).toHaveBeenCalledWith("resend-otp", {
      email: "new@example.com",
      code: "123456",
    });
  });

  it("signs in with a code directly when no session is open", async () => {
    const getAuth = renderAuth();

    await act(async () => {
      await getAuth().loginWithOTP("new@example.com", "123456");
    });

    expect(convexSignOutMock).not.toHaveBeenCalled();
    expect(convexSignInMock).toHaveBeenCalledTimes(1);
  });

  it("saves the details kept at sign-up once their account is signed in, on any page", async () => {
    savePendingSignupProfile({
      email: "New@example.com",
      name: "Ada Lovelace",
      workspaceName: "Analytical Engines",
    });
    authUserRef.current = {
      user: { _id: "user_new", email: "new@example.com", workspaceId: "ws_new", role: "owner" },
      workspaces: [{ _id: "ws_new", name: "new's Workspace", role: "owner" }],
    };

    renderAuth();

    await waitFor(() => {
      expect(completeSignupProfileMutationMock).toHaveBeenCalledWith({
        name: "Ada Lovelace",
        workspaceName: "Analytical Engines",
      });
    });
    await waitFor(() => {
      expect(readPendingSignupProfile("new@example.com")).toBeNull();
    });
    expect(completeSignupProfileMutationMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the details for a later load when saving them fails", async () => {
    completeSignupProfileMutationMock.mockRejectedValue(new Error("Network"));
    savePendingSignupProfile({ email: "new@example.com", name: "Ada", workspaceName: "" });
    authUserRef.current = {
      user: { _id: "user_new", email: "new@example.com", workspaceId: "ws_new", role: "owner" },
      workspaces: [{ _id: "ws_new", name: "new's Workspace", role: "owner" }],
    };

    renderAuth();

    await waitFor(() => {
      expect(completeSignupProfileMutationMock).toHaveBeenCalledWith({ name: "Ada" });
    });
    expect(readPendingSignupProfile("new@example.com")).not.toBeNull();
  });

  it("does not give the details to another account signed in on the browser", async () => {
    savePendingSignupProfile({ email: "new@example.com", name: "Ada", workspaceName: "Engines" });
    authUserRef.current = {
      user: { _id: "user_old", email: "old@example.com", workspaceId: "ws_old", role: "owner" },
      workspaces: [{ _id: "ws_old", name: "Old", role: "owner" }],
    };

    renderAuth();
    await act(async () => {});

    expect(completeSignupProfileMutationMock).not.toHaveBeenCalled();
    expect(readPendingSignupProfile("new@example.com")).not.toBeNull();
  });
});

describe("AuthContext defaultHomePath", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("routes workspace owners with setup permission and unverified widget to /onboarding", () => {
    authUserRef.current = {
      user: { _id: "user_1", email: "owner@example.com", workspaceId: "ws_1", role: "owner" },
      workspaces: [{ _id: "ws_1", name: "Acme", role: "owner" }],
    };
    homeRouteRef.current = {
      hostedOnboardingState: { isWidgetVerified: false },
      myPermissions: ["settings.workspace"],
    };

    const getAuth = renderAuth();
    expect(getAuth().defaultHomePath).toBe("/onboarding");
    expect(getAuth().isHomeRouteLoading).toBe(false);
  });

  it.each(["agent", "viewer"] as const)(
    "routes %s members straight to /inbox without querying onboarding state",
    (role) => {
      authUserRef.current = {
        user: { _id: "user_2", email: `${role}@example.com`, workspaceId: "ws_1", role },
        workspaces: [{ _id: "ws_1", name: "Acme", role }],
      };
      homeRouteRef.current = {
        hostedOnboardingState: { isWidgetVerified: false },
        myPermissions: ["conversations.read"],
      };

      const getAuth = renderAuth();
      expect(getAuth().defaultHomePath).toBe("/inbox");
      expect(getAuth().isHomeRouteLoading).toBe(false);
      expect(homeRouteMock).toHaveBeenLastCalledWith(null);
    }
  );

  it("routes admins without settings.workspace permission to /inbox", () => {
    authUserRef.current = {
      user: { _id: "user_3", email: "limited@example.com", workspaceId: "ws_1", role: "admin" },
      workspaces: [{ _id: "ws_1", name: "Acme", role: "admin" }],
    };
    homeRouteRef.current = {
      hostedOnboardingState: { isWidgetVerified: false },
      myPermissions: ["conversations.read"],
    };

    const getAuth = renderAuth();
    expect(getAuth().defaultHomePath).toBe("/inbox");
  });
});

describe("AuthContext active workspace per tab (#431)", () => {
  const TAB_KEY = "answel_tab_workspace";
  const BROWSER_KEY = "answel_active_workspace";

  function twoWorkspaces() {
    return {
      user: {
        _id: "user_1",
        email: "member@example.com",
        workspaceId: "ws_2",
        role: "admin" as const,
      },
      workspaces: [
        { _id: "ws_1", name: "answel", role: "admin" as const },
        { _id: "ws_2", name: "Kirako", role: "owner" as const },
      ],
    };
  }

  function renderWithRerender() {
    let auth: ReturnType<typeof useAuth> | null = null;
    function Capture() {
      auth = useAuth();
      return null;
    }
    // A new element each time, so that a rerender reads the account data again
    const tree = () => (
      <AuthProvider>
        <Capture />
      </AuthProvider>
    );
    const { rerender } = render(tree());
    return { getAuth: () => auth!, rerender: () => rerender(tree()) };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    homeRouteRef.current = { hostedOnboardingState: undefined, myPermissions: undefined };
    authUserRef.current = twoWorkspaces();
  });

  it("reopens this tab's workspace after a reload, even if another tab chose another one", () => {
    sessionStorage.setItem(TAB_KEY, JSON.stringify({ _id: "ws_1" }));
    localStorage.setItem(BROWSER_KEY, JSON.stringify({ _id: "ws_2" }));

    const { getAuth } = renderWithRerender();
    expect(getAuth().activeWorkspace?._id).toBe("ws_1");
  });

  it("opens a new tab on the browser's last choice", () => {
    localStorage.setItem(BROWSER_KEY, JSON.stringify({ _id: "ws_2" }));

    const { getAuth } = renderWithRerender();
    expect(getAuth().activeWorkspace?._id).toBe("ws_2");
  });

  it("keeps the tab's workspace when another tab or session switches workspace", async () => {
    sessionStorage.setItem(TAB_KEY, JSON.stringify({ _id: "ws_1" }));
    const { getAuth, rerender } = renderWithRerender();
    expect(getAuth().activeWorkspace?._id).toBe("ws_1");

    // Another tab picks Kirako: the browser's choice and the account's workspace change
    localStorage.setItem(BROWSER_KEY, JSON.stringify({ _id: "ws_2" }));
    authUserRef.current = twoWorkspaces();
    await act(async () => {
      rerender();
    });

    expect(getAuth().activeWorkspace?._id).toBe("ws_1");
  });

  it("remembers a switch for this tab and for new tabs", async () => {
    const { getAuth } = renderWithRerender();
    expect(getAuth().needsWorkspaceSelection).toBe(true);

    await act(async () => {
      await getAuth().switchWorkspace("ws_1" as never);
    });

    expect(getAuth().activeWorkspace?._id).toBe("ws_1");
    expect(JSON.parse(sessionStorage.getItem(TAB_KEY)!)).toEqual({ _id: "ws_1" });
    expect(JSON.parse(localStorage.getItem(BROWSER_KEY)!)).toEqual({ _id: "ws_1" });
  });

  it("leaves a workspace the account no longer belongs to", async () => {
    sessionStorage.setItem(TAB_KEY, JSON.stringify({ _id: "ws_1" }));
    const { getAuth, rerender } = renderWithRerender();
    expect(getAuth().activeWorkspace?._id).toBe("ws_1");

    authUserRef.current = {
      ...twoWorkspaces(),
      workspaces: [{ _id: "ws_2", name: "Kirako", role: "owner" }],
    };
    await act(async () => {
      rerender();
    });

    expect(getAuth().activeWorkspace?._id).toBe("ws_2");
  });
});
