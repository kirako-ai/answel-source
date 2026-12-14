import { ConvexClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";

type SignInResponse =
  | {
      status: "success";
      value?: {
        tokens?: {
          token: string;
          refreshToken: string;
        } | null;
      };
    }
  | {
      status: "error";
      errorMessage: string;
    };

type AuthenticatedWorkspace = {
  workspaceId: Id<"workspaces">;
  userId: Id<"users">;
  email: string;
};

function randomSuffix(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function callAuthSignIn(
  convexUrl: string,
  params: Record<string, unknown>
): Promise<{ token?: string }> {
  const response = await fetch(`${convexUrl}/api/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "auth:signIn",
      format: "json",
      args: { provider: "resend-otp", params },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`auth:signIn failed (${response.status}): ${text}`);
  }

  const payload = (await response.json()) as SignInResponse;
  if (payload.status !== "success") {
    throw new Error(`auth:signIn error: ${payload.errorMessage}`);
  }
  return { token: payload.value?.tokens?.token };
}

// Reads the sign-in code that a test deployment keeps for @test.example.com addresses.
async function takeTestEmailCode(convexUrl: string, email: string): Promise<string> {
  const secret = process.env.TEST_ADMIN_SECRET;
  if (!secret) {
    throw new Error("TEST_ADMIN_SECRET is required to read the test sign-in code");
  }
  const response = await fetch(`${convexUrl}/api/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "testAdmin:runTestMutation",
      args: {
        secret,
        name: "testing/helpers:takeTestEmailCode",
        mutationArgsJson: JSON.stringify({ email }),
      },
      format: "json",
    }),
  });
  if (!response.ok) {
    throw new Error(`takeTestEmailCode failed (${response.status}): ${await response.text()}`);
  }
  const json = (await response.json()) as
    | { status: "success"; value: { code: string } }
    | { status: "error"; errorMessage: string };
  if (json.status !== "success") {
    throw new Error(`takeTestEmailCode error: ${json.errorMessage}`);
  }
  return json.value.code;
}

async function signUpAndGetToken(): Promise<{ token: string; email: string }> {
  const convexUrl = process.env.CONVEX_URL?.trim();
  if (!convexUrl) {
    throw new Error("CONVEX_URL environment variable is required");
  }

  const email = `auth-${randomSuffix()}@test.example.com`;

  // Sign-up by e-mail code: request a code, then enter it (no password since 2026-12-11).
  await callAuthSignIn(convexUrl, { email });
  const code = await takeTestEmailCode(convexUrl, email);
  const { token } = await callAuthSignIn(convexUrl, { email, code });
  if (!token) {
    throw new Error("auth:signIn did not return a JWT token");
  }

  return { token, email };
}

export async function authenticateClientForWorkspace(
  client: ConvexClient
): Promise<AuthenticatedWorkspace> {
  const { token, email } = await signUpAndGetToken();
  client.setAuth(async () => token);

  const current = await client.query(api.auth.currentUser, {});
  const workspaceId = current?.user?.workspaceId;
  const userId = current?.user?._id;
  if (!workspaceId || !userId) {
    throw new Error("Failed to resolve authenticated workspace from auth:currentUser");
  }

  return { workspaceId, userId, email };
}
