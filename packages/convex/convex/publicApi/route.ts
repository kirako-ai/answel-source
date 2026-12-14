// Route definitions of the public API (#33). Each route declares its method, path, input and
// output (zod), the scope it needs, and a handler run in one query or mutation. The same
// declarations validate requests, run them and produce the OpenAPI description.

import { z } from "zod";
import type { PaginationResult } from "convex/server";
import type { Doc, Id, TableNames } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { ApiKeyScope } from "../lib/apiKeys";
import { apiError, notFound } from "./errors";

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** Who calls: the workspace of the key, and the member the API acts as. */
export type ApiCallContext = {
  workspaceId: Id<"workspaces">;
  keyId: Id<"apiKeys">;
  keyName: string;
  scope: ApiKeyScope;
  // The key's creator while still a member, else the workspace owner (decision of 2026-12-13).
  // Signs replies by default and is recorded as the actor of the API's writes.
  actorId: Id<"users">;
  requestId: string;
  // A signing secret drawn by the HTTP action for the routes that create one (webhooks, #34):
  // randomness belongs in an action, not in the mutation
  generatedSecret?: string;
};

type Schemas = {
  path?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
};

type Out<S> = S extends z.ZodType ? z.output<S> : Record<string, never>;

export type RouteInput<S extends Schemas> = {
  path: Out<S["path"]>;
  query: Out<S["query"]>;
  body: S["body"] extends z.ZodType ? z.output<S["body"]> : Record<string, never>;
};

type RouteBase<S extends Schemas> = {
  operationId: string;
  method: HttpMethod;
  // OpenAPI form: /v1/contacts/{contactId}
  path: string;
  tag: string;
  summary: string;
  description?: string;
  input: S;
  // Id of a registered response schema (schemas.ts), or null for an empty response
  response: string;
  successStatus?: 200 | 201 | 202;
  // Other success statuses the handler can answer with `respond` (an upsert's 200)
  otherStatuses?: Array<200 | 201 | 202>;
  // Search endpoints also count against the lower search limit
  rateLimit?: "search";
  // A read that can answer 422 (a filter naming someone who is not a member); every write can
  unprocessable?: boolean;
};

export type ReadRoute<S extends Schemas = Schemas> = RouteBase<S> & {
  kind: "read";
  handler: (ctx: QueryCtx, api: ApiCallContext, input: RouteInput<S>) => Promise<unknown>;
};

export type WriteRoute<S extends Schemas = Schemas> = RouteBase<S> & {
  kind: "write";
  // Accepts an `Idempotency-Key` header: the POSTs that create or send something
  idempotent?: boolean;
  // Allowed while the workspace is read-only, as in the app (deleting a contact, #60)
  allowReadOnlyWorkspace?: boolean;
  // Needs a webhook signing secret, drawn by the HTTP action (`ApiCallContext.generatedSecret`)
  generatesSecret?: boolean;
  handler: (ctx: MutationCtx, api: ApiCallContext, input: RouteInput<S>) => Promise<unknown>;
};

export type ApiRoute = ReadRoute | WriteRoute;

export function readRoute<S extends Schemas>(route: Omit<ReadRoute<S>, "kind">): ApiRoute {
  return { ...route, kind: "read" } as unknown as ApiRoute;
}

export function writeRoute<S extends Schemas>(route: Omit<WriteRoute<S>, "kind">): ApiRoute {
  return { ...route, kind: "write" } as unknown as ApiRoute;
}

// ---- Input helpers ----

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

/** `limit` and `cursor` of a paginated list. */
export const paginationQuery = {
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .optional()
    .describe(`Number of items, ${MAX_PAGE_SIZE} at most (default ${DEFAULT_PAGE_SIZE}).`),
  cursor: z.string().min(1).optional().describe("`nextCursor` of the previous page."),
};

export const idParam = (description: string) => z.string().min(1).max(64).describe(description);

/**
 * A key of an object the API stores as given (custom attributes, event properties, ticket
 * form answers). Convex refuses field names starting with $ or _, or not in printable ASCII:
 * refused here with a 400 rather than failing at the write.
 */
export const attributeKey = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[\x20-\x7E]+$/, "ASCII characters only")
  .refine((key) => !key.startsWith("$") && !key.startsWith("_"), "Cannot start with $ or _");

/** An ISO 8601 date, as milliseconds since the epoch. */
export const isoDate = z.iso
  .datetime({ offset: true })
  .transform((value) => Date.parse(value))
  .describe("ISO 8601 date and time, for example 2026-12-13T10:00:00Z.");

// ---- Output helpers ----

/** A handler's answer with another status than the route's `successStatus`. */
export class ApiResponse {
  constructor(
    readonly status: number,
    readonly body: unknown
  ) {}
}

export function respond(status: 200 | 201 | 202, body: unknown): ApiResponse {
  return new ApiResponse(status, body);
}

export function toIso(ms: number | undefined | null): string | null {
  return typeof ms === "number" && Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function toIsoRequired(ms: number): string {
  return new Date(ms).toISOString();
}

export type ApiList<T> = {
  object: "list";
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
};

export function listOf<T>(data: T[], nextCursor: string | null = null): ApiList<T> {
  return { object: "list", data, nextCursor, hasMore: nextCursor !== null };
}

type Paginatable<T> = {
  paginate: (options: { numItems: number; cursor: string | null }) => Promise<PaginationResult<T>>;
};

/**
 * A page of a Convex query. A page can hold fewer items than `limit` when a filter applies
 * after the index: only `nextCursor: null` means the end.
 */
export async function paginate<T>(
  query: Paginatable<T>,
  options: { limit?: number; cursor?: string }
): Promise<{ page: T[]; nextCursor: string | null }> {
  let result: PaginationResult<T>;
  try {
    result = await query.paginate({
      numItems: options.limit ?? DEFAULT_PAGE_SIZE,
      cursor: options.cursor ?? null,
    });
  } catch (error) {
    // A cursor from another list, or altered. Without a cursor, the failure is ours.
    if (options.cursor === undefined) {
      throw error;
    }
    throw apiError(400, "invalid_cursor", "The cursor is not valid for this list.", "cursor");
  }
  return { page: result.page, nextCursor: result.isDone ? null : result.continueCursor };
}

// ---- Loading documents of the caller's workspace ----

type WorkspaceTable = {
  [T in TableNames]: Doc<T> extends { workspaceId: Id<"workspaces"> } ? T : never;
}[TableNames];

/**
 * A document of the caller's workspace by its id, or a 404. A document of another workspace
 * is reported as missing, to reveal nothing (decision of 2026-12-13).
 */
export async function loadOwned<T extends WorkspaceTable>(
  ctx: QueryCtx | MutationCtx,
  api: ApiCallContext,
  table: T,
  id: string,
  label: string,
  param: string | null = null
): Promise<Doc<T>> {
  const normalized = ctx.db.normalizeId(table, id);
  const doc = normalized ? await ctx.db.get(normalized) : null;
  if (!doc || (doc as { workspaceId?: Id<"workspaces"> }).workspaceId !== api.workspaceId) {
    throw notFound(label, param);
  }
  return doc as Doc<T>;
}

/** A member of the caller's workspace, or a 422 naming the parameter. */
export async function requireMember(
  ctx: QueryCtx | MutationCtx,
  api: ApiCallContext,
  userId: string,
  param: string
): Promise<{ userId: Id<"users">; membership: Doc<"workspaceMembers"> }> {
  const normalized = ctx.db.normalizeId("users", userId);
  const membership = normalized
    ? await ctx.db
        .query("workspaceMembers")
        .withIndex("by_user_workspace", (q) =>
          q.eq("userId", normalized).eq("workspaceId", api.workspaceId)
        )
        .first()
    : null;
  if (!normalized || !membership) {
    throw apiError(422, "not_workspace_member", "No member of this workspace has this id.", param);
  }
  return { userId: normalized, membership };
}
