"use client";
import { createOpenAPIPage } from "fumadocs-openapi/ui";

// No playground: the API sends no CORS headers (server to server only), and a page in the
// browser must not hold a secret key. The examples show the requests to run instead.
export const OpenAPIPage = createOpenAPIPage({ playground: { enabled: false } });
