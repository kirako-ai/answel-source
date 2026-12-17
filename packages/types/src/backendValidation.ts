import type { DiscoveryResponse, BackendValidationResult } from "./backend";

const DISCOVERY_REQUEST_TIMEOUT_MS = 10000;

export interface ValidateBackendUrlOptions {
  /**
   * Optional public HTTP base URL serving `/.well-known/answel.json`
   * (e.g. `https://api.answel.com`). When omitted or empty, falls back to
   * deriving the HTTP endpoint from the backend URL (`.convex.cloud` -> `.convex.site`).
   */
  publicApiUrl?: string;
}

/**
 * Resolve the HTTP endpoint URL for a Convex backend.
 * Uses `publicApiUrl` when provided, otherwise converts `.convex.cloud` to `.convex.site`
 * for Convex Cloud URLs and leaves self-hosted URLs unchanged.
 */
export function getHttpEndpointUrl(url: string, publicApiUrl?: string): string {
  const override = publicApiUrl?.trim();
  if (override) {
    return normalizeBackendUrl(override);
  }
  // Convert .convex.cloud to .convex.site for HTTP endpoints
  return normalizeBackendUrl(url).replace(/\.convex\.cloud$/, ".convex.site");
}

export async function validateBackendUrl(
  url: string,
  options?: ValidateBackendUrlOptions
): Promise<BackendValidationResult> {
  // Normalize URL
  const normalizedUrl = normalizeBackendUrl(url);

  // Reject HTTP URLs (require HTTPS)
  if (normalizedUrl.startsWith("http://")) {
    return {
      valid: false,
      error: "HTTPS is required for secure connections",
    };
  }

  // Resolve HTTP endpoint URL (configured public API domain, or .convex.cloud -> .convex.site)
  const httpEndpointUrl = getHttpEndpointUrl(normalizedUrl, options?.publicApiUrl);
  if (httpEndpointUrl.startsWith("http://")) {
    return {
      valid: false,
      error: "HTTPS is required for secure connections",
    };
  }

  try {
    const discoveryUrl = `${httpEndpointUrl}/.well-known/answel.json`;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    if (controller) {
      timeoutHandle = setTimeout(() => {
        controller.abort();
      }, DISCOVERY_REQUEST_TIMEOUT_MS);
    }

    const response = await fetch(discoveryUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      signal: controller?.signal,
    });

    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }

    if (!response.ok) {
      return {
        valid: false,
        error: "Server is not a valid answel instance",
      };
    }

    const data = await response.json();

    // Validate required fields
    if (!data.version || !data.name || !data.convexUrl) {
      return {
        valid: false,
        error: "Server is not a valid answel instance (missing required fields)",
      };
    }

    const discovery: DiscoveryResponse = {
      version: data.version,
      name: data.name,
      convexUrl: data.convexUrl,
      features: data.features,
      signupMode: data.signupMode,
    };

    return {
      valid: true,
      discovery,
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return {
        valid: false,
        error:
          "Could not connect to server. Discovery request timed out after " +
          `${Math.floor(DISCOVERY_REQUEST_TIMEOUT_MS / 1000)}s. Please check the URL and network, then try again.`,
      };
    }

    return {
      valid: false,
      error: "Could not connect to server. Please check the URL and try again.",
    };
  }
}

export function normalizeBackendUrl(url: string): string {
  let normalized = url.trim();

  if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) {
    normalized = `https://${normalized}`;
  }

  return normalized.replace(/\/+$/, "");
}
