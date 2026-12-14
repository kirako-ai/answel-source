import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument } from "../convex/publicApi/openapi";
import { API_ROUTES } from "../convex/publicApi/routes";
import { responseSchema } from "../convex/publicApi/schemas";

/**
 * The OpenAPI description of the public API (#33) is generated from the routes. The file in
 * docs/api must match the code: regenerate it with `pnpm --filter @answel/convex openapi`.
 */

const OPENAPI_FILE = resolve(__dirname, "../../../docs/api/openapi.json");
const METHODS = ["get", "post", "patch", "put", "delete"];

type Operation = {
  operationId: string;
  description?: string;
  responses: Record<string, { headers?: Record<string, unknown> }>;
};

type OpenApiDocument = {
  paths: Record<string, Record<string, Operation>>;
  components: {
    schemas: Record<string, unknown>;
    headers: Record<string, unknown>;
    responses: Record<string, { headers?: Record<string, unknown> }>;
  };
};

describe("OpenAPI description", () => {
  const document = buildOpenApiDocument() as unknown as OpenApiDocument;

  it("is the file in docs/api", () => {
    const generated = `${JSON.stringify(document, null, 2)}\n`;
    if (process.env.UPDATE_OPENAPI === "1") {
      writeFileSync(OPENAPI_FILE, generated);
    }
    expect(existsSync(OPENAPI_FILE)).toBe(true);
    expect(readFileSync(OPENAPI_FILE, "utf8")).toBe(generated);
  });

  it("covers every route, and only them", () => {
    const documented = Object.entries(document.paths).flatMap(([path, operations]) =>
      Object.entries(operations)
        .filter(([method]) => METHODS.includes(method))
        .map(([method, operation]) => `${method.toUpperCase()} ${path} ${operation.operationId}`)
    );
    const routes = API_ROUTES.map((route) => `${route.method} ${route.path} ${route.operationId}`);
    expect(documented.sort()).toEqual(routes.sort());
  });

  it("gives each route a unique operation id and a documented response", () => {
    const ids = API_ROUTES.map((route) => route.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const route of API_ROUTES) {
      expect(responseSchema(route.response), route.operationId).not.toBeNull();
      expect(document.components.schemas[route.response], route.operationId).toBeDefined();
    }
  });

  it("describes the errors and headers each operation can answer", () => {
    const operation = (path: string, method: string) => document.paths[path][method];
    const statuses = (path: string, method: string) => Object.keys(operation(path, method).responses);

    // A read answers 422 only when a filter can name a non-member
    expect(statuses("/v1/conversations", "get")).toContain("422");
    expect(statuses("/v1/conversations/search", "get")).toContain("422");
    expect(statuses("/v1/tickets", "get")).toContain("422");
    expect(statuses("/v1/contacts/{contactId}", "get")).not.toContain("422");
    // 500 everywhere, 413 on writes with a body
    expect(statuses("/v1/contacts/{contactId}", "get")).toContain("500");
    expect(statuses("/v1/tags", "post")).toEqual(expect.arrayContaining(["413", "500"]));
    expect(statuses("/v1/contacts/{contactId}", "delete")).not.toContain("413");
    expect(document.components.responses.Error405.headers).toHaveProperty("Allow");

    for (const name of ["RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset", "Retry-After"]) {
      expect(document.components.headers, name).toHaveProperty(name);
    }
    expect(operation("/v1/contacts", "get").responses["200"].headers).toHaveProperty(
      "RateLimit-Remaining"
    );
    expect(document.components.responses.Error429.headers).toHaveProperty("Retry-After");

    // A reply in an e-mail conversation is sent as an e-mail in the thread: the description says so
    const reply = operation("/v1/conversations/{conversationId}/messages", "post");
    expect(reply.description).toContain("sent as an e-mail in the thread");
  });
});
