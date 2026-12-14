import { useEffect, useMemo, useRef } from "react";
import { useWidgetMutation, widgetMutationRef } from "../lib/convex/hooks";
import {
  createEventBatcher,
  eventBatchEndpoint,
  type EventBatcher,
  type EventBatchPayload,
} from "../lib/eventBatcher";

const trackBatchMutationRef = widgetMutationRef<
  EventBatchPayload,
  { accepted: number }
>("events:trackBatch");

function getSessionStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

interface UseEventBatcherOptions {
  convexUrl: string | undefined;
  activeWorkspaceId: string | undefined;
  sessionId: string;
  sessionTokenRef: React.MutableRefObject<string | null>;
}

/** One batcher per widget: page views and tracked events leave in groups (#148). */
export function useEventBatcher({
  convexUrl,
  activeWorkspaceId,
  sessionId,
  sessionTokenRef,
}: UseEventBatcherOptions): EventBatcher {
  const trackBatch = useWidgetMutation(trackBatchMutationRef);
  const trackBatchRef = useRef(trackBatch);
  trackBatchRef.current = trackBatch;
  const sessionRef = useRef({ activeWorkspaceId, sessionId });
  sessionRef.current = { activeWorkspaceId, sessionId };

  const batcher = useMemo(
    () =>
      createEventBatcher({
        endpoint: eventBatchEndpoint(convexUrl),
        sendWithMutation: (payload) => trackBatchRef.current(payload),
        getSession: () => {
          const sessionToken = sessionTokenRef.current;
          const { activeWorkspaceId: workspaceId, sessionId: currentSessionId } =
            sessionRef.current;
          if (!sessionToken || !workspaceId) return null;
          return { workspaceId, sessionToken, sessionId: currentSessionId };
        },
        storage: getSessionStorage(),
      }),
    [convexUrl, sessionTokenRef]
  );

  useEffect(() => {
    batcher.start();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        batcher.flush({ unload: true });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      batcher.stop();
    };
  }, [batcher]);

  return batcher;
}
