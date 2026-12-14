import { createOpenAPI } from "fumadocs-openapi/server";

// The API reference is generated at build time from the OpenAPI description that the
// backend tests keep in sync with the code. Never copy it by hand.
export const openapi = createOpenAPI({
  input: ["../../docs/api/openapi.json"],
});
