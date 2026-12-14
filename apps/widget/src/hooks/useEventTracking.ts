import { useCallback, useEffect, useRef } from "react";
import type { Id } from "@answel/convex/dataModel";
import {
  setIdentifyCallback,
  setTrackEventCallback,
  type UserIdentification,
  type EventProperties,
} from "../main";
import { useWidgetMutation, widgetMutationRef } from "../lib/convex/hooks";
import type { EventBatcher } from "../lib/eventBatcher";
import { buildCustomAttributesPatch, mergeWidgetCustomAttributes } from "../utils/customAttributes";

interface UseEventTrackingOptions {
  visitorId: Id<"visitors"> | null;
  activeWorkspaceId: string | undefined;
  sessionToken?: string | null;
  sessionTokenRef: React.MutableRefObject<string | null>;
  userInfo: UserIdentification | undefined;
  setUserInfo: React.Dispatch<React.SetStateAction<UserIdentification | undefined>>;
  onTrackEventName?: (name: string) => void;
  eventBatcher: EventBatcher;
}

type WidgetEventPropertyValue = string | number | boolean | null | Array<string | number>;
type WidgetEventProperties = Record<string, WidgetEventPropertyValue>;

const identifyVisitorMutationRef = widgetMutationRef<
  {
    visitorId: Id<"visitors">;
    sessionToken?: string;
    email?: string;
    name?: string;
    externalUserId?: string;
    userHash?: string;
    customAttributes?: Record<string, unknown>;
    origin: string;
  },
  null
>("visitors:identify");

function normalizeEventProperties(
  properties: EventProperties | undefined
): WidgetEventProperties | undefined {
  if (!properties) {
    return undefined;
  }

  const normalized: WidgetEventProperties = {};
  for (const [key, value] of Object.entries(properties)) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      normalized[key] = value;
      continue;
    }

    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === "string" || typeof item === "number")
    ) {
      normalized[key] = value;
    }
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export function useEventTracking({
  visitorId,
  activeWorkspaceId,
  sessionToken,
  sessionTokenRef,
  userInfo: _userInfo,
  setUserInfo,
  onTrackEventName,
  eventBatcher,
}: UseEventTrackingOptions) {
  const identifyVisitor = useWidgetMutation(identifyVisitorMutationRef);
  const pendingIdentifyQueueRef = useRef<UserIdentification[]>([]);
  const visitorIdRef = useRef<Id<"visitors"> | null>(visitorId);
  visitorIdRef.current = visitorId;
  const identifyVisitorRef = useRef(identifyVisitor);
  identifyVisitorRef.current = identifyVisitor;

  const sendIdentify = useCallback(
    (user: UserIdentification, targetVisitorId: Id<"visitors">, token: string) => {
      const customAttributes = buildCustomAttributesPatch(user);
      identifyVisitorRef
        .current({
          visitorId: targetVisitorId,
          sessionToken: token,
          email: user.email,
          name: user.name,
          externalUserId: user.userId,
          userHash: user.userHash,
          ...(customAttributes ? { customAttributes } : {}),
          origin: window.location.origin,
        })
        .catch(console.error);
    },
    []
  );

  // Replay identify calls queued while the session was still booting (#285)
  useEffect(() => {
    const activeToken = sessionToken ?? sessionTokenRef.current;
    if (!visitorId || !activeToken || pendingIdentifyQueueRef.current.length === 0) {
      return;
    }
    const queued = pendingIdentifyQueueRef.current.splice(0);
    for (const user of queued) {
      sendIdentify(user, visitorId, activeToken);
    }
  }, [visitorId, sessionToken, sessionTokenRef, sendIdentify]);

  // Identification callback
  const handleIdentify = useCallback(
    (user: UserIdentification) => {
      setUserInfo((prev) => {
        const mergedCustomAttributes = mergeWidgetCustomAttributes(
          prev?.customAttributes,
          buildCustomAttributesPatch(user)
        );
        return {
          ...user,
          ...(mergedCustomAttributes ? { customAttributes: mergedCustomAttributes } : {}),
        };
      });

      const activeVisitorId = visitorIdRef.current;
      const activeToken = sessionTokenRef.current;
      if (activeVisitorId && activeToken) {
        if (pendingIdentifyQueueRef.current.length > 0) {
          const queued = pendingIdentifyQueueRef.current.splice(0);
          for (const pendingUser of queued) {
            sendIdentify(pendingUser, activeVisitorId, activeToken);
          }
        }
        sendIdentify(user, activeVisitorId, activeToken);
      } else {
        pendingIdentifyQueueRef.current.push(user);
      }
    },
    [sessionTokenRef, setUserInfo, sendIdentify]
  );

  useEffect(() => {
    setIdentifyCallback(handleIdentify);
    return () => {
      setIdentifyCallback(null);
    };
  }, [handleIdentify]);

  // Event tracking callback
  const handleTrackEvent = useCallback(
    (name: string, properties?: EventProperties) => {
      if (!visitorId || !activeWorkspaceId) {
        console.warn("[answel widget] Cannot track event - visitor not initialized");
        return;
      }
      onTrackEventName?.(name);
      eventBatcher.enqueue({
        type: "event",
        name,
        properties: normalizeEventProperties(properties),
        url: window.location.href,
      });
    },
    [visitorId, activeWorkspaceId, eventBatcher, onTrackEventName]
  );

  useEffect(() => {
    setTrackEventCallback(handleTrackEvent);
    return () => {
      setTrackEventCallback(null);
    };
  }, [handleTrackEvent]);

  return {
    handleIdentify,
    handleTrackEvent,
    identifyVisitor,
  };
}
