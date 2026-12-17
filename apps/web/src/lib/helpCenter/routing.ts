/**
 * Routing of the public help center (#188).
 *
 * Public address: `<help host>/<identifier>/...`, for example `help.answel.com/acme/articles/setup`.
 * The help host comes from NEXT_PUBLIC_HELP_CENTER_URL. The middleware rewrites its requests to
 * the internal routes under `/hc/<identifier>/...`, which hold the server-rendered pages.
 *
 * Without NEXT_PUBLIC_HELP_CENTER_URL (local development, tests, self-hosting), the internal
 * routes are served as they are on any host: `/hc/<identifier>/...`.
 * When the help host is set, `/hc/...` answers 404 on every other host, so the content has a
 * single public address.
 *
 * Custom domains (#190): with a help host set, a request on any other host outside the help
 * host's domain (not `app.answel.com`, not localhost) may be a workspace's custom domain,
 * `help.client.com`, routed by Cloudflare for SaaS. The middleware looks the host up in Convex;
 * when it belongs to an active custom domain, the help center is served at the root of that
 * host, and its shared address (`help.answel.com/<identifier>/...`) redirects there.
 *
 * Kept free of Next.js imports so the middleware, server components and tests share it.
 */

import { HELP_CENTER_LANGUAGES, type HelpCenterLanguage } from "./messages";

export const HELP_CENTER_INTERNAL_PREFIX = "/hc";

/** Request headers set by the middleware for the help center pages. */
export const HELP_CENTER_BASE_PATH_HEADER = "x-answel-help-base-path";
export const HELP_CENTER_ORIGIN_HEADER = "x-answel-help-origin";
export const HELP_CENTER_IDENTIFIER_HEADER = "x-answel-help-identifier";
export const HELP_CENTER_LANGUAGE_HEADER = "x-answel-help-language";

/** Placeholder of the help center identifier in a base path template. */
export const HELP_CENTER_IDENTIFIER_PLACEHOLDER = "{helpCenter}";

/**
 * Public path prefix of a help center, from the template set by the middleware. The root
 * template `/` (custom domain) gives an empty prefix.
 */
export function resolveHelpCenterBasePath(template: string, identifier: string): string {
  return template.split(HELP_CENTER_IDENTIFIER_PLACEHOLDER).join(identifier).replace(/\/+$/, "");
}

export function getConfiguredHelpCenterUrl(
  value: string | undefined = process.env.NEXT_PUBLIC_HELP_CENTER_URL
): URL | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

function normalizeHost(host: string | null | undefined): string {
  return (host ?? "").trim().toLowerCase();
}

/** Host name without its port, and without a trailing dot. */
function hostName(host: string): string {
  if (host.startsWith("[")) {
    return host.slice(0, host.indexOf("]") + 1);
  }
  return host.replace(/:\d+$/, "").replace(/\.$/, "");
}

/** Domain the help host belongs to: `help.answel.com` -> `answel.com`. */
function helpHostDomain(helpHost: string): string {
  const labels = hostName(helpHost).split(".");
  return labels.length > 2 ? labels.slice(1).join(".") : labels.join(".");
}

function isLocalOrIpHost(name: string): boolean {
  return (
    name === "localhost" ||
    name.endsWith(".localhost") ||
    name.startsWith("[") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(name) ||
    !name.includes(".")
  );
}

/**
 * Whether a request host may be a workspace's custom domain (#190), to be looked up in Convex.
 * Never the help host, a host of its domain (the app), localhost or an IP address. Custom
 * domains need the help host to be configured.
 */
export function isCustomDomainCandidate(
  host: string | null | undefined,
  helpCenterUrl: URL | null = getConfiguredHelpCenterUrl()
): boolean {
  if (!helpCenterUrl) {
    return false;
  }
  const name = hostName(normalizeHost(host));
  if (!name || isLocalOrIpHost(name)) {
    return false;
  }
  const ownDomain = helpHostDomain(normalizeHost(helpCenterUrl.host));
  return name !== ownDomain && !name.endsWith(`.${ownDomain}`);
}

function firstPathSegment(path: string): string | null {
  const segment = path.split("/").filter(Boolean)[0];
  if (!segment) {
    return null;
  }
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return segment.toLowerCase();
  }
}

export type HelpCenterRouteResolution =
  /** Not a help center request: the app handles it as usual. */
  | { kind: "app" }
  /** A help center request. */
  | {
      kind: "help-center";
      /** Help center identifier, null for host-level paths such as `/robots.txt`. */
      identifier: string | null;
      /** Internal path to render (`/hc/...`). */
      internalPath: string;
      /**
       * Public path prefix of the help center, with `{helpCenter}` where its identifier goes:
       * `/{helpCenter}` on the help host, `/hc/{helpCenter}` without one, `/` (the root) on a
       * custom domain (#190). Pages fill in the identifier as stored, so links stay canonical.
       */
      basePathTemplate: string;
      /** Public origin of the help center, when known from the configuration. */
      origin: string | null;
    }
  /** Internal help center path requested on a host that must not serve it. */
  | { kind: "not-found" };

/**
 * Maps a request (host and path) to the help center it belongs to.
 *
 * Custom domains (#190): `customDomainIdentifier` is the help center identifier the middleware
 * found for this host (`isCustomDomainCandidate`, then a Convex lookup). The help center is
 * then served at the root of the host
 * (`help.client.com/articles/setup` -> `/hc/<identifier>/articles/setup`).
 */
export function resolveHelpCenterWorkspace(
  host: string | null | undefined,
  path: string,
  helpCenterUrl: URL | null = getConfiguredHelpCenterUrl(),
  customDomainIdentifier: string | null = null
): HelpCenterRouteResolution {
  const requestHost = normalizeHost(host);
  const helpHost = helpCenterUrl ? normalizeHost(helpCenterUrl.host) : null;
  const pathname = path.startsWith("/") ? path : `/${path}`;

  if (customDomainIdentifier && isCustomDomainCandidate(requestHost, helpCenterUrl)) {
    const identifier = customDomainIdentifier.toLowerCase();
    return {
      kind: "help-center",
      identifier,
      internalPath: `${HELP_CENTER_INTERNAL_PREFIX}/${encodeURIComponent(identifier)}${
        pathname === "/" ? "" : pathname
      }`,
      basePathTemplate: "/",
      origin: `https://${hostName(requestHost)}`,
    };
  }

  if (helpHost && requestHost === helpHost) {
    const identifier = pathname === "/robots.txt" ? null : firstPathSegment(pathname);
    return {
      kind: "help-center",
      identifier,
      internalPath: `${HELP_CENTER_INTERNAL_PREFIX}${pathname === "/" ? "" : pathname}`,
      basePathTemplate: `/${HELP_CENTER_IDENTIFIER_PLACEHOLDER}`,
      origin: helpCenterUrl ? helpCenterUrl.origin : null,
    };
  }

  const isInternalPath =
    pathname === HELP_CENTER_INTERNAL_PREFIX ||
    pathname.startsWith(`${HELP_CENTER_INTERNAL_PREFIX}/`);
  if (!isInternalPath) {
    return { kind: "app" };
  }
  if (helpHost) {
    return { kind: "not-found" };
  }

  const identifier = firstPathSegment(pathname.slice(HELP_CENTER_INTERNAL_PREFIX.length));
  return {
    kind: "help-center",
    identifier,
    internalPath: pathname,
    basePathTemplate: `${HELP_CENTER_INTERNAL_PREFIX}/${HELP_CENTER_IDENTIFIER_PLACEHOLDER}`,
    origin: null,
  };
}

/**
 * Address on the custom domain of a help host request (`/<identifier>/<rest>`), for the
 * permanent redirect once the custom domain is active (#190). Keeps the rest of the path and
 * the query string.
 */
export function buildCustomDomainRedirectUrl(
  pathname: string,
  search: string,
  customHostname: string
): string {
  const rest = pathname.split("/").filter(Boolean).slice(1).join("/");
  return `https://${customHostname}/${rest}${search}`;
}

/** Public URL of a help center page, as shown to admins (settings, article editor). */
export function buildPublicHelpCenterUrl(
  identifier: string,
  path = "",
  helpCenterUrl: URL | null = getConfiguredHelpCenterUrl()
): string {
  const suffix = path && !path.startsWith("/") ? `/${path}` : path;
  if (helpCenterUrl) {
    return `${helpCenterUrl.origin}/${identifier}${suffix}`;
  }
  return `${HELP_CENTER_INTERNAL_PREFIX}/${identifier}${suffix}`;
}

/**
 * Language segment of an internal help center path (`/hc/<identifier>/<lang>/...`), or null when
 * the URL uses the default language (no language prefix).
 */
export function extractHelpCenterPathLanguage(internalPath: string): HelpCenterLanguage | null {
  const segments = internalPath.split("/").filter(Boolean);
  if (segments[0] !== HELP_CENTER_INTERNAL_PREFIX.slice(1) || segments.length < 3) {
    return null;
  }
  let candidate = segments[2];
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    return null;
  }
  return (HELP_CENTER_LANGUAGES as readonly string[]).includes(candidate)
    ? (candidate as HelpCenterLanguage)
    : null;
}

/**
 * Public path prefix of one language of a help center (#189): the default language has no
 * prefix (`/acme/articles/...`), the others add their code (`/acme/fr/articles/...`).
 */
export function languageBasePath(
  basePath: string,
  language: string,
  defaultLanguage: string
): string {
  return language === defaultLanguage ? basePath : `${basePath}/${language}`;
}

/** Links inside the public pages, relative to the help center's base path. */
export function helpCenterLinks(basePath: string) {
  const encode = (slug: string) => encodeURIComponent(slug);
  return {
    home: () => basePath || "/",
    article: (slug: string) => `${basePath}/articles/${encode(slug)}`,
    collection: (slug: string) => `${basePath}/collections/${encode(slug)}`,
    search: (query?: string) =>
      query ? `${basePath}/search?q=${encodeURIComponent(query)}` : `${basePath}/search`,
    sitemap: () => `${basePath}/sitemap.xml`,
  };
}

export type HelpCenterLinks = ReturnType<typeof helpCenterLinks>;
