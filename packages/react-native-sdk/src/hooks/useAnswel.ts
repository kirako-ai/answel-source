import { useEffect, useState, useCallback } from "react";
import { AnswelSDK } from "../AnswelSDK";
import type {
  VisitorState,
  SDKConfig,
  UserIdentification,
  EventProperties,
} from "@answel/sdk-core";

export function useAnswel() {
  const [isInitialized, setIsInitialized] = useState(AnswelSDK.isInitialized());
  const [visitorState, setVisitorState] = useState<VisitorState | null>(
    isInitialized ? AnswelSDK.getVisitorState() : null
  );

  useEffect(() => {
    // Check initialization status periodically until initialized
    if (!isInitialized) {
      const checkInterval = setInterval(() => {
        if (AnswelSDK.isInitialized()) {
          setIsInitialized(true);
          setVisitorState(AnswelSDK.getVisitorState());
          clearInterval(checkInterval);
        }
      }, 100);
      return () => clearInterval(checkInterval);
    }

    // Subscribe to SDK events
    const unsubscribe = AnswelSDK.addEventListener((event) => {
      if (event.type === "visitor_created" || event.type === "visitor_identified") {
        setVisitorState(AnswelSDK.getVisitorState());
      }
    });

    return unsubscribe;
  }, [isInitialized]);

  const initialize = useCallback(async (config: SDKConfig) => {
    await AnswelSDK.initialize(config);
    setIsInitialized(true);
    setVisitorState(AnswelSDK.getVisitorState());
  }, []);

  const identify = useCallback(async (user: UserIdentification) => {
    await AnswelSDK.identify(user);
    setVisitorState(AnswelSDK.getVisitorState());
  }, []);

  const trackEvent = useCallback(async (name: string, properties?: EventProperties) => {
    await AnswelSDK.trackEvent(name, properties);
  }, []);

  const logout = useCallback(async () => {
    await AnswelSDK.logout();
    setVisitorState(AnswelSDK.getVisitorState());
  }, []);

  const presentMessenger = useCallback(() => {
    AnswelSDK.present();
  }, []);

  const presentHelpCenter = useCallback(() => {
    AnswelSDK.presentHelpCenter();
  }, []);

  const presentCarousel = useCallback((carouselId: string) => {
    AnswelSDK.presentCarousel(carouselId);
  }, []);

  return {
    isInitialized,
    visitorState,
    visitorId: visitorState?.visitorId ?? null,
    initialize,
    identify,
    trackEvent,
    logout,
    presentMessenger,
    presentHelpCenter,
    presentCarousel,
  };
}
