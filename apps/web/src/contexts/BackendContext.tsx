"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { StoredBackend, DiscoveryResponse } from "@answel/types";
import { validateBackendUrl } from "@answel/types";

// The app is hosted: its backend is fixed by the deployment configuration, never chosen by users.
const BACKEND_URL = process.env.NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL;
const PUBLIC_API_URL = process.env.NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL;

function buildBackend(url: string, discovery: DiscoveryResponse): StoredBackend {
  return {
    url: url.replace(/\/$/, ""),
    name: discovery.name,
    convexUrl: discovery.convexUrl,
    lastUsed: new Date().toISOString(),
    signupMode: discovery.signupMode,
  };
}

interface BackendContextType {
  /** The configured backend, once its discovery document has loaded. */
  activeBackend: StoredBackend | null;
  isLoading: boolean;
  convexUrl: string | null;
}

const BackendContext = createContext<BackendContextType | null>(null);

export function BackendProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [activeBackend, setActiveBackend] = useState<StoredBackend | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadBackend() {
      if (!BACKEND_URL) {
        console.error("NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL is not configured.");
        setIsLoading(false);
        return;
      }

      try {
        const result = await validateBackendUrl(BACKEND_URL, {
          publicApiUrl: PUBLIC_API_URL,
        });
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
  }, []);

  return (
    <BackendContext.Provider
      value={{
        activeBackend,
        isLoading,
        convexUrl: activeBackend?.convexUrl ?? null,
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
