import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference, type FunctionReference } from "convex/server";
import { validateBackendUrl } from "@answel/types";

/**
 * Server-side Convex boundary of the web app: public queries and mutations called from
 * server components, route handlers and server actions (public help center, #188).
 * Never import it from a client component.
 */

type ServerArgs = Record<string, unknown>;

export type ServerQueryRef<Args extends ServerArgs, Result> = FunctionReference<
  "query",
  "public",
  Args,
  Result
>;

export type ServerMutationRef<Args extends ServerArgs, Result> = FunctionReference<
  "mutation",
  "public",
  Args,
  Result
>;

export function serverQueryRef<Args extends ServerArgs, Result>(
  functionName: string
): ServerQueryRef<Args, Result> {
  return makeFunctionReference<"query", Args, Result>(functionName) as ServerQueryRef<
    Args,
    Result
  >;
}

export function serverMutationRef<Args extends ServerArgs, Result>(
  functionName: string
): ServerMutationRef<Args, Result> {
  return makeFunctionReference<"mutation", Args, Result>(functionName) as ServerMutationRef<
    Args,
    Result
  >;
}

let convexUrlPromise: Promise<string> | null = null;

async function discoverConvexUrl(): Promise<string> {
  // Same backend as the browser (BackendContext): the API address comes from the discovery
  // document of NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL. NEXT_PUBLIC_CONVEX_URL is the fallback
  // when no default backend is configured (local development).
  const backendUrl = process.env.NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL?.trim();
  const publicApiUrl = process.env.NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL?.trim();
  if (backendUrl) {
    const result = await validateBackendUrl(backendUrl, { publicApiUrl });
    if (!result.valid || !result.discovery) {
      throw new Error(`Configured backend validation failed: ${result.error ?? "unknown error"}`);
    }
    return result.discovery.convexUrl;
  }
  const explicitUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (explicitUrl) {
    return explicitUrl;
  }
  throw new Error("NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL is not configured.");
}

export async function resolveServerConvexUrl(): Promise<string> {
  if (!convexUrlPromise) {
    convexUrlPromise = discoverConvexUrl().catch((error: unknown) => {
      // Retry on the next request rather than caching a failure.
      convexUrlPromise = null;
      throw error;
    });
  }
  return await convexUrlPromise;
}

export async function runServerQuery<Args extends ServerArgs, Result>(
  queryRef: ServerQueryRef<Args, Result>,
  args: Args
): Promise<Result> {
  const client = new ConvexHttpClient(await resolveServerConvexUrl());
  return (await client.query(queryRef as never, args as never)) as Result;
}

export async function runServerMutation<Args extends ServerArgs, Result>(
  mutationRef: ServerMutationRef<Args, Result>,
  args: Args
): Promise<Result> {
  const client = new ConvexHttpClient(await resolveServerConvexUrl());
  return (await client.mutation(mutationRef as never, args as never)) as Result;
}

/**
 * Runs a public query as the signed-in user whose Convex Auth token is given. The backend
 * checks the token: this is how a route handler learns who is calling, never from the body.
 */
export async function runServerQueryAsUser<Args extends ServerArgs, Result>(
  queryRef: ServerQueryRef<Args, Result>,
  args: Args,
  authToken: string
): Promise<Result> {
  const client = new ConvexHttpClient(await resolveServerConvexUrl());
  client.setAuth(authToken);
  return (await client.query(queryRef as never, args as never)) as Result;
}
