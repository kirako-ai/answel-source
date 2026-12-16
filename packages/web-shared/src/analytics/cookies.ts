const ROOT_SHARED_DOMAIN = "answel.com";

/**
 * First-party cookie domain shared between answel.com and app.answel.com.
 * Returns undefined on localhost or preview hosts so host-only cookies work there.
 */
export function resolveSharedCookieDomain(hostname?: string): string | undefined {
  const host = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : ""))
    .trim()
    .toLowerCase();
  if (!host) {
    return undefined;
  }
  if (host === ROOT_SHARED_DOMAIN || host.endsWith(`.${ROOT_SHARED_DOMAIN}`)) {
    return `.${ROOT_SHARED_DOMAIN}`;
  }
  return undefined;
}

export function readCookie(name: string, cookieString?: string): string | null {
  const raw = cookieString ?? (typeof document !== "undefined" ? document.cookie : "");
  if (!raw) {
    return null;
  }
  const target = `${name}=`;
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(target)) {
      const value = trimmed.slice(target.length);
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export interface WriteCookieOptions {
  maxAgeSeconds: number;
  domain?: string;
  secure?: boolean;
  sameSite?: "Lax" | "Strict" | "None";
}

export function writeCookie(name: string, value: string, options: WriteCookieOptions): void {
  if (typeof document === "undefined") {
    return;
  }
  const domain = options.domain ?? resolveSharedCookieDomain();
  const secure =
    options.secure ?? (typeof window !== "undefined" && window.location.protocol === "https:");
  const sameSite = options.sameSite ?? "Lax";
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    `SameSite=${sameSite}`,
  ];
  if (domain) {
    parts.push(`Domain=${domain}`);
  }
  if (secure) {
    parts.push("Secure");
  }
  document.cookie = parts.join("; ");
}

export function deleteCookie(name: string, options?: { domain?: string }): void {
  if (typeof document === "undefined") {
    return;
  }
  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  const sharedDomain = options?.domain ?? resolveSharedCookieDomain();
  const base = [`${name}=`, "Path=/", "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT", "SameSite=Lax"];
  if (secure) {
    base.push("Secure");
  }
  // Clear host-only cookie and shared domain cookie so stale values cannot survive.
  document.cookie = base.join("; ");
  if (sharedDomain) {
    document.cookie = [...base, `Domain=${sharedDomain}`].join("; ");
  }
}
