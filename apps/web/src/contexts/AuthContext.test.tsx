import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";

const { convexSignInMock } = vi.hoisted(() => ({
  convexSignInMock: vi.fn(),
}));

vi.mock("@convex-dev/auth/react", () => ({
  useAuthActions: () => ({ signIn: convexSignInMock, signOut: vi.fn() }),
}));

vi.mock("./hooks/useAuthConvex", () => ({
  useAuthConvex: () => ({
    completeSignupProfileMutation: vi.fn(),
    convexAuthUser: null,
    switchWorkspaceMutation: vi.fn(),
  }),
  useAuthHomeRouteConvex: () => ({ hostedOnboardingState: undefined }),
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
