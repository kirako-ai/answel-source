import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

const { convexSignInMock, authUserRef, homeRouteRef, homeRouteMock } = vi.hoisted(() => ({
  convexSignInMock: vi.fn(),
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
  useAuthActions: () => ({ signIn: convexSignInMock, signOut: vi.fn() }),
}));

vi.mock("./hooks/useAuthConvex", () => ({
  useAuthConvex: () => ({
    completeSignupProfileMutation: vi.fn(),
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
