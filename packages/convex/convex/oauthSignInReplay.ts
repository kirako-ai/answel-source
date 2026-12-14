import { v } from "convex/values";
import {
  makeFunctionReference,
  type HttpRouter,
  type PublicHttpAction,
  type RouteSpec,
} from "convex/server";
import { httpAction, internalMutation, internalQuery, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * Makes the start of an OAuth sign-in idempotent.
 *
 * Convex Auth starts GitHub, Google and Apple sign-ins at `/api/auth/signin/<provider>?code=<verifier>`.
 * Each request to that URL draws new PKCE/state/nonce cookies and overwrites the signature stored
 * on the verifier. When the browser loads the URL twice (a network retry, a preload, an extension),
 * the browser can keep the cookies of one request while the database keeps the signature of the
 * other: the provider callback then fails with "Invalid state" (production, 2026-12-14).
 *
 * The first request for a verifier runs Convex Auth's handler and its response is stored; any
 * other request for the same verifier gets that exact response (same redirect, same cookies)
 * without touching the verifier again.
 */

export const OAUTH_SIGN_IN_PATH_PREFIX = "/api/auth/signin/";
const REPLAY_TTL_MS = 2 * 60 * 1000;
const DUPLICATE_WAIT_MS = 10_000;
const DUPLICATE_POLL_MS = 150;

type StoredResponse = { status: number; location?: string; setCookies: string[] };
type ClaimResult = "first" | "duplicate" | "unknown";
type ReplayState =
  | { state: "pending" }
  | { state: "ready"; response: StoredResponse }
  | { state: "missing" };
type HttpHandler = (ctx: ActionCtx, request: Request) => Promise<Response>;

const storedResponseValidator = v.object({
  status: v.number(),
  location: v.optional(v.string()),
  setCookies: v.array(v.string()),
});

const CLAIM_REF = makeFunctionReference<"mutation", { verifier: string }, ClaimResult>(
  "oauthSignInReplay:claim"
);
const COMPLETE_REF = makeFunctionReference<
  "mutation",
  { verifier: string; response: StoredResponse },
  null
>("oauthSignInReplay:complete");
const RELEASE_REF = makeFunctionReference<"mutation", { verifier: string }, null>(
  "oauthSignInReplay:release"
);
const GET_REF = makeFunctionReference<"query", { verifier: string }, ReplayState>(
  "oauthSignInReplay:get"
);
const PURGE_REF = makeFunctionReference<"mutation", { id: Id<"authSignInReplays"> }, null>(
  "oauthSignInReplay:purge"
);

/** Records the first request for a sign-in verifier that Convex Auth knows. */
export const claim = internalMutation({
  args: { verifier: v.string() },
  returns: v.union(v.literal("first"), v.literal("duplicate"), v.literal("unknown")),
  handler: async (ctx, { verifier }): Promise<ClaimResult> => {
    const verifierId = ctx.db.normalizeId("authVerifiers", verifier);
    if (verifierId === null || (await ctx.db.get(verifierId)) === null) {
      // Convex Auth answers this one with an error: nothing to store.
      return "unknown";
    }
    const existing = await ctx.db
      .query("authSignInReplays")
      .withIndex("by_verifier", (q) => q.eq("verifier", verifier))
      .unique();
    if (existing !== null) {
      return "duplicate";
    }
    const id = await ctx.db.insert("authSignInReplays", {
      verifier,
      expiresAt: Date.now() + REPLAY_TTL_MS,
    });
    await ctx.scheduler.runAfter(REPLAY_TTL_MS, PURGE_REF, { id });
    return "first";
  },
});

export const complete = internalMutation({
  args: { verifier: v.string(), response: storedResponseValidator },
  returns: v.null(),
  handler: async (ctx, { verifier, response }) => {
    const existing = await ctx.db
      .query("authSignInReplays")
      .withIndex("by_verifier", (q) => q.eq("verifier", verifier))
      .unique();
    if (existing !== null) {
      await ctx.db.patch(existing._id, { response });
    }
    return null;
  },
});

/** Forgets a first request that failed, so that the next one runs Convex Auth again. */
export const release = internalMutation({
  args: { verifier: v.string() },
  returns: v.null(),
  handler: async (ctx, { verifier }) => {
    const existing = await ctx.db
      .query("authSignInReplays")
      .withIndex("by_verifier", (q) => q.eq("verifier", verifier))
      .unique();
    if (existing !== null) {
      await ctx.db.delete(existing._id);
    }
    return null;
  },
});

export const get = internalQuery({
  args: { verifier: v.string() },
  returns: v.union(
    v.object({ state: v.literal("pending") }),
    v.object({ state: v.literal("ready"), response: storedResponseValidator }),
    v.object({ state: v.literal("missing") })
  ),
  handler: async (ctx, { verifier }): Promise<ReplayState> => {
    const existing = await ctx.db
      .query("authSignInReplays")
      .withIndex("by_verifier", (q) => q.eq("verifier", verifier))
      .unique();
    if (existing === null) {
      return { state: "missing" };
    }
    return existing.response
      ? { state: "ready", response: existing.response }
      : { state: "pending" };
  },
});

export const purge = internalMutation({
  args: { id: v.id("authSignInReplays") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    if ((await ctx.db.get(id)) !== null) {
      await ctx.db.delete(id);
    }
    return null;
  },
});

/**
 * Lists the `Set-Cookie` headers of a response. `Headers.get` joins them with ", ", which also
 * appears inside `Expires=Mon, 14 Dec ...`: split only before a `name=` that follows a comma.
 */
export function readSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === "function") {
    return withGetSetCookie.getSetCookie();
  }
  const joined = headers.get("set-cookie");
  return joined ? joined.split(/,\s*(?=[^;,=\s]+=)/) : [];
}

function toResponse(stored: StoredResponse): Response {
  const headers = new Headers();
  if (stored.location !== undefined) {
    headers.set("Location", stored.location);
  }
  for (const cookie of stored.setCookies) {
    headers.append("Set-Cookie", cookie);
  }
  return new Response(null, { status: stored.status, headers });
}

async function replayFirstResponse(
  ctx: ActionCtx,
  request: Request,
  verifier: string,
  run: HttpHandler
): Promise<Response> {
  const deadline = Date.now() + DUPLICATE_WAIT_MS;
  while (Date.now() < deadline) {
    const replay = await ctx.runQuery(GET_REF, { verifier });
    if (replay.state === "ready") {
      return toResponse(replay.response);
    }
    if (replay.state === "missing") {
      // The first request failed and was released: this one may try again.
      return await run(ctx, request);
    }
    await new Promise((resolve) => setTimeout(resolve, DUPLICATE_POLL_MS));
  }
  return new Response("Sign-in already in progress", { status: 409 });
}

function replayable(original: PublicHttpAction): PublicHttpAction {
  // Convex keeps the function given to `httpAction` on `_handler`; Convex Auth builds its route
  // with `httpActionGeneric`. The test suite fails if this stops being true.
  const run = (original as unknown as { _handler?: HttpHandler })._handler;
  if (typeof run !== "function") {
    throw new Error("The Convex Auth sign-in route handler cannot be wrapped");
  }

  return httpAction(async (ctx, request) => {
    const verifier = new URL(request.url).searchParams.get("code");
    if (verifier === null) {
      return await run(ctx, request);
    }

    const claimed = await ctx.runMutation(CLAIM_REF, { verifier });
    if (claimed === "unknown") {
      return await run(ctx, request);
    }
    if (claimed === "duplicate") {
      return await replayFirstResponse(ctx, request, verifier, run);
    }

    let response: Response;
    try {
      response = await run(ctx, request);
    } catch (error) {
      await ctx.runMutation(RELEASE_REF, { verifier });
      throw error;
    }
    if (response.status >= 400) {
      await ctx.runMutation(RELEASE_REF, { verifier });
      return response;
    }
    await ctx.runMutation(COMPLETE_REF, {
      verifier,
      response: {
        status: response.status,
        location: response.headers.get("Location") ?? undefined,
        setCookies: readSetCookies(response.headers),
      },
    });
    return response;
  });
}

/**
 * Returns `http` with `route` replaced so that Convex Auth's OAuth sign-in route is registered
 * idempotent. Use it as `auth.addHttpRoutes(withReplayableOAuthSignIn(http))`.
 */
export function withReplayableOAuthSignIn(http: HttpRouter): HttpRouter {
  const route = (spec: RouteSpec): void => {
    if (
      "pathPrefix" in spec &&
      spec.pathPrefix === OAUTH_SIGN_IN_PATH_PREFIX &&
      spec.method === "GET"
    ) {
      http.route({ ...spec, handler: replayable(spec.handler) });
      return;
    }
    http.route(spec);
  };
  return new Proxy(http, {
    get: (target, property, receiver) =>
      property === "route" ? route : Reflect.get(target, property, receiver),
  });
}
