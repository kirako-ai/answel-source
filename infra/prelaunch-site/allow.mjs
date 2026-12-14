// Paths the pre-launch Worker may serve on answel.com.
// Everything else, including the rest of the marketing site, is denied.

export const PAGES = ["delete-account", "privacy"];

export const PUBLIC_FILES = [
  "/favicon.ico",
  "/favicon.svg",
  "/apple-touch-icon.png",
  "/logo-on-light.svg",
  "/logo-on-dark.svg",
  "/og.png",
];

const PUBLIC = new Set(PUBLIC_FILES);

/**
 * @param {string} pathname
 * @returns {"page" | "asset" | "robots" | "deny"}
 */
export function classify(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return "deny";
  if (
    pathname.includes("%") ||
    pathname.includes("\\") ||
    pathname.includes("\0") ||
    pathname.includes("//")
  ) {
    return "deny";
  }
  const segments = pathname.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) return "deny";

  if (pathname === "/robots.txt") return "robots";

  for (const page of PAGES) {
    if (
      pathname === `/${page}` ||
      pathname === `/${page}/` ||
      pathname === `/${page}.html` ||
      pathname === `/${page}/index` ||
      pathname === `/${page}/index.html`
    ) {
      return "page";
    }
  }

  if (PUBLIC.has(pathname)) return "asset";

  const staticPrefix = "/_next/static/";
  if (pathname.startsWith(staticPrefix)) {
    const rest = pathname.slice(staticPrefix.length);
    if (!rest || rest.endsWith("/")) return "deny";
    if (rest.split("/").some((segment) => segment === "")) return "deny";
    if (rest.toLowerCase().endsWith(".html")) return "deny";
    return "asset";
  }

  return "deny";
}

/**
 * @param {string} pathname
 * @returns {string | null}
 */
export function pageName(pathname) {
  if (classify(pathname) !== "page") return null;
  const segment = pathname.split("/").filter(Boolean)[0];
  return segment.endsWith(".html") ? segment.slice(0, -".html".length) : segment;
}
