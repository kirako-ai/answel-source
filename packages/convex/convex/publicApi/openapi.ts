// OpenAPI description of the public API (#33), generated from the routes and their zod
// schemas: the same declarations validate the requests. `docs/api/openapi.json` is this
// document, written by `pnpm --filter @answel/convex openapi`; a test fails when they differ.

import { z } from "zod";
import { MAX_IDEMPOTENCY_KEY_LENGTH, MAX_STORED_BODY_BYTES } from "./idempotency";
import { RATE_LIMITS } from "./rateLimit";
import type { ApiRoute } from "./route";
import { API_ROUTES } from "./routes";
import { apiSchemas } from "./schemas";
import {
  DELIVERY_TIMEOUT_MS,
  MAX_ATTEMPTS,
  MAX_EVENT_DATA_BYTES,
  MAX_PENDING_DELIVERIES_PER_ENDPOINT,
  WEBHOOK_EVENT_DESCRIPTIONS,
  WEBHOOK_EVENT_TYPES,
  type WebhookEventType,
} from "../webhooks/catalog";

export type JsonSchema = Record<string, unknown>;

const API_VERSION = "1.0.0";
const COMPONENT_PREFIX = "#/components/schemas/";

function ref(id: string): JsonSchema {
  return { $ref: `${COMPONENT_PREFIX}${id}` };
}

// Keys zod adds that an OpenAPI schema object does not need
const DROPPED_KEYS = new Set(["$schema", "$id", "id"]);

function clean(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(Object.entries(schema).filter(([key]) => !DROPPED_KEYS.has(key)));
}

/** JSON Schema of an input (path, query or body), as the client sends it. Also used by MCP. */
export function inputSchema(schema: z.ZodType): JsonSchema {
  return clean(
    z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as unknown as JsonSchema
  );
}

function parameters(route: ApiRoute): JsonSchema[] {
  const result: JsonSchema[] = [];
  for (const [location, schema] of [
    ["path", route.input.path],
    ["query", route.input.query],
  ] as const) {
    if (!schema) continue;
    const objectSchema = inputSchema(schema);
    const properties = (objectSchema.properties ?? {}) as Record<string, JsonSchema>;
    const required = new Set((objectSchema.required ?? []) as string[]);
    for (const [name, property] of Object.entries(properties)) {
      const { description, ...propertySchema } = property;
      result.push({
        name,
        in: location,
        required: location === "path" || required.has(name),
        ...(typeof description === "string" ? { description } : {}),
        schema: propertySchema,
      });
    }
  }
  return result;
}

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: "Invalid request: a parameter is missing or wrong (see error.param).",
  401: "Missing, invalid or revoked API key.",
  403: "The key cannot write (read scope), or the workspace is read-only.",
  404: "Not found, or in another workspace.",
  405: "This method is not allowed on this path: the Allow header lists those that are.",
  409: "Conflict: already exists, or an Idempotency-Key reused for another request.",
  413: "The request body is larger than 900 KB.",
  422: "Refused by a business rule (see error.code).",
  429: "Rate limit reached: retry after Retry-After seconds.",
  500: "Unexpected error on our side. Retry later; a write can be retried safely with the same Idempotency-Key.",
};

// Response headers, described once in components.headers
const HEADERS: Record<string, JsonSchema> = {
  "Request-Id": {
    description: "Id of the request, to give to support.",
    schema: { type: "string" },
  },
  "RateLimit-Limit": {
    description: "Requests allowed in the current minute for this workspace.",
    schema: { type: "integer" },
  },
  "RateLimit-Remaining": {
    description: "Requests left in the current minute.",
    schema: { type: "integer" },
  },
  "RateLimit-Reset": {
    description: "Seconds until the current minute ends and the count starts again.",
    schema: { type: "integer" },
  },
  "Retry-After": {
    description: "Seconds to wait before sending the request again.",
    schema: { type: "integer" },
  },
  "Idempotent-Replayed": {
    description: "true when the response is the one stored for this Idempotency-Key.",
    schema: { type: "string", enum: ["true"] },
  },
  Allow: { description: "Methods allowed on this path.", schema: { type: "string" } },
};

function headerRefs(names: string[]): JsonSchema {
  return Object.fromEntries(names.map((name) => [name, { $ref: `#/components/headers/${name}` }]));
}

const RATE_LIMIT_HEADERS = ["RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset"];

// Headers of the errors. RateLimit-* come once the key is authenticated and the request
// counted, so not on a 401 or a 405 (headers of a response are optional in OpenAPI)
function errorHeaders(status: number): string[] {
  if (status === 401) return ["Request-Id"];
  if (status === 405) return ["Request-Id", "Allow"];
  return ["Request-Id", ...RATE_LIMIT_HEADERS, ...(status === 429 ? ["Retry-After"] : [])];
}

function errorStatuses(route: ApiRoute): number[] {
  if (route.kind === "write") {
    return [400, 401, 403, 404, 409, ...(route.input.body ? [413] : []), 422, 429, 500];
  }
  return [400, 401, 404, ...(route.unprocessable ? [422] : []), 429, 500];
}

function responses(route: ApiRoute): JsonSchema {
  const success = [route.successStatus ?? 200, ...(route.otherStatuses ?? [])];
  const result: JsonSchema = {};
  for (const status of success) {
    result[String(status)] = {
      description: status === 201 ? "Created." : status === 202 ? "Accepted." : "OK.",
      headers: headerRefs([
        "Request-Id",
        ...RATE_LIMIT_HEADERS,
        ...(route.kind === "write" && route.idempotent ? ["Idempotent-Replayed"] : []),
      ]),
      content: { "application/json": { schema: ref(route.response) } },
    };
  }
  for (const status of errorStatuses(route)) {
    result[String(status)] = { $ref: `#/components/responses/Error${status}` };
  }
  return result;
}

function operation(route: ApiRoute): JsonSchema {
  const params = parameters(route);
  if (route.kind === "write" && route.idempotent) {
    params.push({
      name: "Idempotency-Key",
      in: "header",
      required: false,
      description: `Send the same request again with the same key within 24 hours to get the first response instead of acting twice. A key belongs to the API key that sends it. The same key with another request answers 409 idempotency_key_reused. A response larger than ${MAX_STORED_BODY_BYTES / 1024} KB is not kept: the request sent again answers 409 idempotency_response_unavailable, without acting twice.`,
      schema: { type: "string", maxLength: MAX_IDEMPOTENCY_KEY_LENGTH },
    });
  }
  return {
    operationId: route.operationId,
    summary: route.summary,
    ...(route.description ? { description: route.description } : {}),
    tags: [route.tag],
    "x-answel-scope": route.kind === "write" ? "read_write" : "read",
    ...(route.kind === "write" && route.allowReadOnlyWorkspace
      ? { "x-answel-allowed-when-read-only": true }
      : {}),
    ...(params.length > 0 ? { parameters: params } : {}),
    ...(route.input.body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: inputSchema(route.input.body) } },
          },
        }
      : {}),
    responses: responses(route),
  };
}

// Events whose `data` has a documented shape of its own (the others are described on the event)
const EVENT_DATA_SCHEMAS: Partial<Record<WebhookEventType, string>> = {
  "lead.captured": "LeadCapturedEventData",
  "lead.booking_clicked": "LeadBookingClickedEventData",
};

function eventBody(type: WebhookEventType): JsonSchema {
  const data = EVENT_DATA_SCHEMAS[type];
  return data
    ? {
        allOf: [
          ref("WebhookEvent"),
          {
            type: "object",
            properties: { type: { const: type }, data: ref(data) },
          },
        ],
      }
    : ref("WebhookEvent");
}

// The requests answel sends to a subscribed endpoint (#34), in the OpenAPI 3.1 `webhooks` object
function webhookOperations(): Record<string, JsonSchema> {
  const header = (name: string, description: string) => ({
    name,
    in: "header",
    required: true,
    description,
    schema: { type: "string" },
  });
  return Object.fromEntries(
    WEBHOOK_EVENT_TYPES.map((type) => [
      type,
      {
        post: {
          summary: type,
          description: WEBHOOK_EVENT_DESCRIPTIONS[type],
          tags: ["Webhooks"],
          parameters: [
            header("webhook-id", "Id of the event: the same at every attempt, to deduplicate."),
            header("webhook-timestamp", "Time of the attempt, in seconds since the epoch."),
            header(
              "webhook-signature",
              "v1,<base64 HMAC-SHA256 of id.timestamp.body>, one per valid secret, separated by spaces."
            ),
          ],
          requestBody: {
            required: true,
            content: { "application/json": { schema: eventBody(type) } },
          },
          responses: {
            "200": {
              description: `Any 2xx answer within ${DELIVERY_TIMEOUT_MS / 1000} seconds acknowledges the event. Otherwise it is sent again, ${MAX_ATTEMPTS} attempts in all; a 410 stops the attempts.`,
            },
          },
        },
      },
    ])
  );
}

let servedDocument: string | null = null;

/** The document served on GET /v1/openapi.json, built once per instance of the runtime. */
export function openApiDocumentJson(): string {
  servedDocument ??= JSON.stringify(buildOpenApiDocument());
  return servedDocument;
}

export function buildOpenApiDocument(routes: ApiRoute[] = API_ROUTES): JsonSchema {
  const registry = z.toJSONSchema(apiSchemas, {
    uri: (id) => `${COMPONENT_PREFIX}${id}`,
    unrepresentable: "any",
  }) as unknown as { schemas: Record<string, JsonSchema> };
  const schemas = Object.fromEntries(
    Object.entries(registry.schemas)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([id, schema]) => [id, clean(schema)])
  );

  const paths: Record<string, Record<string, JsonSchema>> = {};
  for (const route of routes) {
    paths[route.path] ??= {};
    paths[route.path][route.method.toLowerCase()] = operation(route);
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "answel API",
      version: API_VERSION,
      description: [
        "The public API of answel: conversations, contacts, tickets, help center, tags, and the status of surveys, campaigns and product messages.",
        "",
        "Authenticate with a workspace API key: `Authorization: Bearer ans_live_...`. A key opens one workspace only. A `read` key can only read; a `read_write` key can do everything.",
        "",
        "Fields are camelCase, dates ISO 8601 (UTC). Lists are paginated by cursor: `?limit=50&cursor=...`, answered with `{ data, nextCursor, hasMore }`; only `nextCursor: null` means the end.",
        "",
        `Rate limits: ${RATE_LIMITS.default.limit} requests a minute per workspace, all keys together, and ${RATE_LIMITS.search.limit} searches. Headers RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, and Retry-After on a 429.`,
        "",
        "A method a path does not support answers 405 with an Allow header. A request body larger than 900 KB answers 413.",
        "",
        "While a workspace is read-only (trial over, unpaid), reads work and writes answer 403 `workspace_read_only`, except deleting a contact.",
        "",
        `Webhooks: subscribe an endpoint with /v1/webhook-endpoints. Each event is a POST of the same object as GET /v1/events, signed as Standard Webhooks describes (headers webhook-id, webhook-timestamp, webhook-signature; verify with the endpoint's secret and a Standard Webhooks library, refusing a timestamp more than 5 minutes old). Delivery is at least once and unordered: deduplicate with webhook-id. A 2xx answer within ${DELIVERY_TIMEOUT_MS / 1000} seconds, the first kilobyte of its body included, acknowledges; otherwise the event is sent again, ${MAX_ATTEMPTS} attempts over about 45 hours, without following redirects. An endpoint whose every delivery fails for 3 days is disabled and the owner and admins are told by e-mail. An endpoint with ${MAX_PENDING_DELIVERIES_PER_ENDPOINT} deliveries still pending takes no more events until it has room: their deliveries are recorded as canceled (queue_full), and the events stay in GET /v1/events. An event over ${MAX_EVENT_DATA_BYTES / 1024} KB carries the ids of its object only (truncated: true). Nothing is delivered while the workspace is read-only. Events and deliveries are kept 30 days.`,
      ].join("\n"),
    },
    servers: [{ url: "https://api.answel.com" }],
    security: [{ bearerAuth: [] }],
    tags: [...new Set(routes.map((route) => route.tag))].map((name) => ({ name })),
    paths,
    webhooks: webhookOperations(),
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", description: "A workspace API key." },
      },
      headers: HEADERS,
      responses: Object.fromEntries(
        Object.entries(ERROR_DESCRIPTIONS).map(([status, description]) => [
          `Error${status}`,
          {
            description,
            headers: headerRefs(errorHeaders(Number(status))),
            content: { "application/json": { schema: ref("Error") } },
          },
        ])
      ),
      schemas,
    },
  };
}
