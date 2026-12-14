// Launch site for answel.com (#291).
// Serves the static export of apps/site on answel.com (answel-prelaunch-site is the rollback).
// Do not deploy this onto answel.com before launch. Preview deploys set SITE_PREVIEW=1.
// Licensed under AGPL-3.0, like the rest of the repository.

import { apexRedirect, applyHeaders, PREVIEW_ROBOTS } from "./headers.mjs";

function methodNotAllowed() {
  return new Response("Method not allowed\n", {
    status: 405,
    headers: {
      Allow: "GET, HEAD",
      "content-type": "text/plain; charset=utf-8",
    },
  });
}

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> }, SITE_PREVIEW?: string }} env
   */
  async fetch(request, env) {
    const preview = env.SITE_PREVIEW === "1";
    const url = new URL(request.url);

    if (request.method !== "GET" && request.method !== "HEAD") {
      return applyHeaders(methodNotAllowed(), { pathname: url.pathname, preview });
    }

    const dest = apexRedirect(url);
    if (dest) {
      return applyHeaders(new Response(null, { status: 301, headers: { Location: dest.href } }), {
        pathname: url.pathname,
        preview,
      });
    }

    // A preview URL must not be indexable. Production serves the export's robots.txt.
    if (preview && (url.pathname === "/robots.txt" || url.pathname === "/robots.txt/")) {
      return applyHeaders(
        new Response(request.method === "HEAD" ? null : PREVIEW_ROBOTS, {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8" },
        }),
        { pathname: "/robots.txt", preview },
      );
    }

    const asset = await env.ASSETS.fetch(request);
    return applyHeaders(asset, { pathname: url.pathname, preview });
  },
};
