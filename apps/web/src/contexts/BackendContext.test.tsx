import { afterEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { getHttpEndpointUrl, validateBackendUrl } from "@answel/types";

const DISCOVERY_PAYLOAD = {
  version: "0.1.0",
  name: "answel",
  convexUrl: "https://happy-otter-123.convex.cloud",
  features: { chat: true },
};

function mockDiscoveryFetch() {
  const fetchMock = vi.fn().mockImplementation(
    async () =>
      new Response(JSON.stringify(DISCOVERY_PAYLOAD), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("getHttpEndpointUrl & validateBackendUrl", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("derives .convex.site when no publicApiUrl is provided", () => {
    expect(getHttpEndpointUrl("https://happy-otter-123.convex.cloud")).toBe(
      "https://happy-otter-123.convex.site"
    );
    expect(getHttpEndpointUrl("https://happy-otter-123.convex.cloud/")).toBe(
      "https://happy-otter-123.convex.site"
    );
    expect(getHttpEndpointUrl("https://happy-otter-123.convex.cloud", "")).toBe(
      "https://happy-otter-123.convex.site"
    );
    expect(getHttpEndpointUrl("https://happy-otter-123.convex.cloud", "   ")).toBe(
      "https://happy-otter-123.convex.site"
    );
    expect(getHttpEndpointUrl("https://self-hosted.example.com/")).toBe(
      "https://self-hosted.example.com"
    );
  });

  it("prefers publicApiUrl when set", () => {
    expect(
      getHttpEndpointUrl("https://happy-otter-123.convex.cloud", "https://api.answel.com")
    ).toBe("https://api.answel.com");
    expect(
      getHttpEndpointUrl("https://happy-otter-123.convex.cloud", "https://api.answel.com/")
    ).toBe("https://api.answel.com");
    expect(getHttpEndpointUrl("https://happy-otter-123.convex.cloud", "api.answel.com")).toBe(
      "https://api.answel.com"
    );
  });

  it("fetches /.well-known/answel.json from publicApiUrl when provided and falls back to .convex.site otherwise", async () => {
    const fetchMock = mockDiscoveryFetch();

    const withOverride = await validateBackendUrl("https://happy-otter-123.convex.cloud", {
      publicApiUrl: "https://api.answel.com/",
    });
    expect(withOverride.valid).toBe(true);
    expect(withOverride.discovery?.convexUrl).toBe(DISCOVERY_PAYLOAD.convexUrl);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://api.answel.com/.well-known/answel.json",
      expect.objectContaining({ method: "GET" })
    );

    const withoutOverride = await validateBackendUrl("https://happy-otter-123.convex.cloud");
    expect(withoutOverride.valid).toBe(true);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://happy-otter-123.convex.site/.well-known/answel.json",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("rejects non-HTTPS publicApiUrl", async () => {
    const fetchMock = mockDiscoveryFetch();
    const result = await validateBackendUrl("https://happy-otter-123.convex.cloud", {
      publicApiUrl: "http://api.answel.com",
    });
    expect(result).toEqual({
      valid: false,
      error: "HTTPS is required for secure connections",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("BackendProvider & resolveServerConvexUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("uses NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL for browser discovery when set", async () => {
    const fetchMock = mockDiscoveryFetch();
    vi.stubEnv("NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL", "https://happy-otter-123.convex.cloud");
    vi.stubEnv("NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL", "https://api.answel.com");

    const { BackendProvider, useBackend } = await import("./BackendContext");
    let resolvedConvexUrl: string | null = null;
    function Consumer() {
      const { convexUrl } = useBackend();
      resolvedConvexUrl = convexUrl;
      return null;
    }

    render(
      <BackendProvider>
        <Consumer />
      </BackendProvider>
    );

    await waitFor(() => {
      expect(resolvedConvexUrl).toBe(DISCOVERY_PAYLOAD.convexUrl);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.answel.com/.well-known/answel.json",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("falls back to .convex.site for browser discovery when NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL is unset", async () => {
    const fetchMock = mockDiscoveryFetch();
    vi.stubEnv("NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL", "https://happy-otter-123.convex.cloud");
    vi.stubEnv("NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL", "");

    const { BackendProvider, useBackend } = await import("./BackendContext");
    let resolvedConvexUrl: string | null = null;
    function Consumer() {
      const { convexUrl } = useBackend();
      resolvedConvexUrl = convexUrl;
      return null;
    }

    render(
      <BackendProvider>
        <Consumer />
      </BackendProvider>
    );

    await waitFor(() => {
      expect(resolvedConvexUrl).toBe(DISCOVERY_PAYLOAD.convexUrl);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://happy-otter-123.convex.site/.well-known/answel.json",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("passes NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL during server-side discovery too", async () => {
    const fetchMock = mockDiscoveryFetch();
    vi.stubEnv("NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL", "https://happy-otter-123.convex.cloud");
    vi.stubEnv("NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL", "https://api.answel.com");

    const { resolveServerConvexUrl } = await import("../lib/convex/server");
    const convexUrl = await resolveServerConvexUrl();

    expect(convexUrl).toBe(DISCOVERY_PAYLOAD.convexUrl);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.answel.com/.well-known/answel.json",
      expect.objectContaining({ method: "GET" })
    );
  });
});
