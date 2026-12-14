// Pre-launch site for answel.com (#36, #291).
// Serves only the account-deletion and privacy pages, plus the files they need.
// Every other path is 404. Replaced by the full site at launch.
// Licensed under AGPL-3.0, like the rest of the repository.

import { classify, pageName } from "./allow.mjs";

const ROBOTS_HEADER = "noindex, nofollow";
const ROBOTS_BODY = "User-agent: *\nDisallow: /\n";

class RobotsMeta {
  element(element) {
    element.prepend('<meta name="robots" content="noindex">', { html: true });
  }
}

function notFound() {
  return new Response("Not found\n", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

function withRobots(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", ROBOTS_HEADER);
  const type = headers.get("content-type") ?? "";
  const stamped = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
  if (response.status === 200 && type.includes("text/html")) {
    return new HTMLRewriter().on("head", new RobotsMeta()).transform(stamped);
  }
  return stamped;
}

async function fetchAsset(request, env, pathname) {
  const url = new URL(request.url);
  url.pathname = pathname;
  url.search = "";
  const assetRequest = new Request(url, { method: request.method });
  return env.ASSETS.fetch(assetRequest);
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return withRobots(notFound());
    }

    const { pathname } = new URL(request.url);
    const kind = classify(pathname);

    if (kind === "robots") {
      return withRobots(
        new Response(request.method === "HEAD" ? null : ROBOTS_BODY, {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8" },
        })
      );
    }

    if (kind === "page") {
      const page = pageName(pathname);
      for (const candidate of [`/${page}.html`, `/${page}/index.html`]) {
        const asset = await fetchAsset(request, env, candidate);
        if (asset.status !== 404) return withRobots(asset);
      }
      return withRobots(notFound());
    }

    if (kind === "asset") {
      const asset = await fetchAsset(request, env, pathname);
      if (asset.status === 404) return withRobots(notFound());
      return withRobots(asset);
    }

    return withRobots(notFound());
  },
};
