import React, { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { AnswelSDK } from "../AnswelSDK";
import type { SDKConfig } from "@answel/sdk-core";

interface AnswelContextValue {
  isInitialized: boolean;
  workspaceId: string;
}

const AnswelContext = createContext<AnswelContextValue | null>(null);

export function useOptionalAnswelContext(): AnswelContextValue | null {
  return useContext(AnswelContext);
}

export function useAnswelContext(): AnswelContextValue {
  const context = useOptionalAnswelContext();
  if (!context) {
    throw new Error("useAnswelContext must be used within AnswelProvider");
  }
  return context;
}

interface AnswelContextProviderProps {
  value: AnswelContextValue;
  client: ConvexReactClient;
  children: ReactNode;
}

export function AnswelContextProvider({ value, client, children }: AnswelContextProviderProps) {
  return (
    <AnswelContext.Provider value={value}>
      <ConvexProvider client={client}>{children}</ConvexProvider>
    </AnswelContext.Provider>
  );
}

interface AnswelProviderProps {
  config: SDKConfig;
  children: ReactNode;
}

export function AnswelProvider({ config, children }: AnswelProviderProps) {
  const [isInitialized, setIsInitialized] = useState(false);
  const [convexClient, setConvexClient] = useState<ConvexReactClient | null>(null);

  useEffect(() => {
    const init = async () => {
      await AnswelSDK.initialize(config);
      setConvexClient(new ConvexReactClient(config.convexUrl));
      setIsInitialized(true);
    };

    init().catch(console.error);

    return () => {
      AnswelSDK.reset().catch(console.error);
    };
  }, [config.workspaceId, config.convexUrl]);

  if (!isInitialized || !convexClient) {
    return null;
  }

  return (
    <AnswelContextProvider
      value={{ isInitialized, workspaceId: config.workspaceId }}
      client={convexClient}
    >
      {children}
    </AnswelContextProvider>
  );
}
