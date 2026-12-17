import { NextResponse, type NextRequest } from "next/server";
import {
  HELP_CENTER_BASE_PATH_HEADER,
  HELP_CENTER_IDENTIFIER_HEADER,
  HELP_CENTER_LANGUAGE_HEADER,
  HELP_CENTER_ORIGIN_HEADER,
  buildCustomDomainRedirectUrl,
  extractHelpCenterPathLanguage,
  getConfiguredHelpCenterUrl,
  isCustomDomainCandidate,
  resolveHelpCenterWorkspace,
} from "@/lib/helpCenter/routing";
import {
  lookupActiveCustomDomain,
  lookupCustomDomainIdentifier,
  pendingCustomDomainResponse,
} from "@/lib/helpCenter/customDomains";

/**
 * Serves the public help center (#188): on the help host (NEXT_PUBLIC_HELP_CENTER_URL),
 * `/<identifier>/...` is rewritten to the internal routes `/hc/<identifier>/...`.
 * On a workspace's active custom domain (#190), `/...` is rewritten to `/hc/<identifier>/...`,
 * and the help host address of that help center redirects (301) to the custom domain.
 * See `lib/helpCenter/routing.ts`.
 */
export async function middleware(request: NextRequest): Promise<NextResponse> {
  const host = request.headers.get("host");
  const helpCenterUrl = getConfiguredHelpCenterUrl();
  const isCandidate = !!host && isCustomDomainCandidate(host, helpCenterUrl);
  const lookedUp = isCandidate && host ? await lookupCustomDomainIdentifier(host) : null;
  // A host outside answel's domain that is not an active custom domain yet (CNAME created,
  // certificate or activation pending, or never added): a waiting page instead of the app.
  // A failed lookup (undefined) serves the request as before.
  if (isCandidate && lookedUp === null) {
    return pendingCustomDomainResponse();
  }
  const customDomainIdentifier = lookedUp ?? null;

  const resolution = resolveHelpCenterWorkspace(
    host,
    request.nextUrl.pathname,
    helpCenterUrl,
    customDomainIdentifier
  );

  if (resolution.kind === "app") {
    if (
      request.headers.has(HELP_CENTER_IDENTIFIER_HEADER) ||
      request.headers.has(HELP_CENTER_LANGUAGE_HEADER)
    ) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.delete(HELP_CENTER_IDENTIFIER_HEADER);
      requestHeaders.delete(HELP_CENTER_LANGUAGE_HEADER);
      return NextResponse.next({ request: { headers: requestHeaders } });
    }
    return NextResponse.next();
  }
  if (resolution.kind === "not-found") {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (!customDomainIdentifier && helpCenterUrl && resolution.identifier) {
    const customHostname = await lookupActiveCustomDomain(resolution.identifier);
    if (customHostname) {
      return NextResponse.redirect(
        buildCustomDomainRedirectUrl(
          request.nextUrl.pathname,
          request.nextUrl.search,
          customHostname
        ),
        301
      );
    }
  }

  // Always overwrite these headers: a visitor must not choose them.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(HELP_CENTER_BASE_PATH_HEADER, resolution.basePathTemplate);
  if (resolution.origin) {
    requestHeaders.set(HELP_CENTER_ORIGIN_HEADER, resolution.origin);
  } else {
    requestHeaders.delete(HELP_CENTER_ORIGIN_HEADER);
  }
  if (resolution.identifier) {
    requestHeaders.set(HELP_CENTER_IDENTIFIER_HEADER, resolution.identifier);
  } else {
    requestHeaders.delete(HELP_CENTER_IDENTIFIER_HEADER);
  }
  const pathLanguage = extractHelpCenterPathLanguage(resolution.internalPath);
  if (pathLanguage) {
    requestHeaders.set(HELP_CENTER_LANGUAGE_HEADER, pathLanguage);
  } else {
    requestHeaders.delete(HELP_CENTER_LANGUAGE_HEADER);
  }

  if (resolution.internalPath === request.nextUrl.pathname) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }
  const url = request.nextUrl.clone();
  url.pathname = resolution.internalPath;
  return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
