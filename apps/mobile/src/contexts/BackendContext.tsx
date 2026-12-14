import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { StoredBackend, DiscoveryResponse } from "@answel/types";
import { validateBackendUrl } from "@answel/types";

// The app is hosted: its backend is fixed by the build configuration, never chosen by users.
const BACKEND_URL =
  process.env.EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL?.trim() ||
  process.env.EXPO_PUBLIC_CONVEX_URL?.trim() ||
  undefined;

function buildBackend(url: string, discovery: DiscoveryResponse): StoredBackend {
  return {
    url: url.replace(/\/$/, ""),
    name: discovery.name,
    convexUrl: discovery.convexUrl,
    features: discovery.features,
    signupMode: discovery.signupMode,
    lastUsed: new Date().toISOString(),
  };
}

interface BackendContextType {
  /** The configured backend, once its discovery document has loaded. */
  activeBackend: StoredBackend | null;
  isLoading: boolean;
  convexUrl: string | null;
  /** Loads the configured backend again, after a network failure for instance. */
  retry: () => void;
}

const BackendContext = createContext<BackendContextType | null>(null);

export function BackendProvider({ children }: { children: React.ReactNode }) {
  const [activeBackend, setActiveBackend] = useState<StoredBackend | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function loadBackend() {
      if (!BACKEND_URL) {
        console.error("EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL is not configured.");
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const result = await validateBackendUrl(BACKEND_URL);
        if (cancelled) {
          return;
        }
        if (result.valid && result.discovery) {
          setActiveBackend(buildBackend(BACKEND_URL, result.discovery));
        } else {
          console.error("Configured backend validation failed:", result.error);
        }
      } catch (error) {
        console.error("Failed to load the configured backend:", error);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadBackend();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return (
    <BackendContext.Provider
      value={{
        activeBackend,
        isLoading,
        convexUrl: activeBackend?.convexUrl ?? null,
        retry,
      }}
    >
      {children}
    </BackendContext.Provider>
  );
}

export function useBackend() {
  const context = useContext(BackendContext);
  if (!context) {
    throw new Error("useBackend must be used within a BackendProvider");
  }
  return context;
}
