import { Platform } from "react-native";
import {
  initializeClient,
  setStorageAdapter,
  bootSession as bootSessionApi,
  identifyVisitor as identifyVisitorApi,
  trackAutoEvent as trackAutoEventApi,
  revokeSession as revokeSessionApi,
  setVisitorId,
  setSessionToken,
  setSessionExpiresAt,
  clearSessionToken,
  setSessionId,
  setUser,
  clearUser,
  getVisitorState,
  generateSessionId,
  emitEvent,
  type DeviceInfo,
  type SDKConfig,
  type UserIdentification,
  type VisitorId,
} from "@answel/sdk-core";
import {
  clearPersistedSessionId,
  clearPersistedSessionToken,
  clearPersistedVisitorId,
  getOrCreateSessionId,
  getStorageAdapter,
  persistSessionId,
  persistSessionToken,
  persistVisitorId,
} from "./storageService";
import type { SessionServiceContract } from "./contracts";
import {
  scheduleRefresh,
  setupAppStateListener,
  startHeartbeat,
  stopHeartbeat,
  stopRefreshTimer,
} from "./lifecycleService";
import { answelSDKState } from "./state";

const REACT_NATIVE_SDK_VERSION = "0.1.0";

function mobileClientPlatform(): "ios" | "android" | undefined {
  return Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : undefined;
}

function getDeviceInfo(): DeviceInfo {
  return {
    os: Platform.OS,
    platform: mobileClientPlatform(),
    deviceType: "mobile",
  };
}

export async function initializeSession(config: SDKConfig): Promise<void> {
  if (answelSDKState.isSDKInitialized) {
    console.warn("[AnswelSDK] SDK already initialized");
    return;
  }

  const storage = getStorageAdapter();
  setStorageAdapter({
    getItem: (key) => storage.getItem(key),
    setItem: (key, value) => storage.setItem(key, value),
    removeItem: (key) => storage.removeItem(key),
  });

  initializeClient(config);

  const sessionId = await getOrCreateSessionId();
  setSessionId(sessionId);

  const device = getDeviceInfo();
  const bootResult = await bootSessionApi({
    sessionId,
    device,
    clientPlatform: mobileClientPlatform(),
    clientType: "mobile_sdk",
    clientVersion: REACT_NATIVE_SDK_VERSION,
    clientIdentifier: "@answel/react-native-sdk",
  });

  const visitorId = bootResult.visitor._id as VisitorId;
  setVisitorId(visitorId);
  setSessionToken(bootResult.sessionToken);
  setSessionExpiresAt(bootResult.expiresAt);
  await persistVisitorId(visitorId);
  await persistSessionToken(bootResult.sessionToken, bootResult.expiresAt);
  emitEvent("visitor_created", { visitorId });

  scheduleRefresh(bootResult.expiresAt);
  startHeartbeat(visitorId);

  if (!answelSDKState.sessionStartTracked) {
    answelSDKState.sessionStartTracked = true;
    trackAutoEventApi({
      visitorId,
      sessionToken: bootResult.sessionToken,
      eventType: "session_start",
      sessionId,
      properties: {
        platform: Platform.OS,
      },
    }).catch(console.error);
  }

  setupAppStateListener(visitorId, sessionId);
  answelSDKState.isSDKInitialized = true;

  if (config.debug) {
    console.log("[AnswelSDK] Initialized successfully");
  }
}

export async function identifyUser(user: UserIdentification): Promise<void> {
  if (!answelSDKState.isSDKInitialized) {
    console.warn("[AnswelSDK] SDK not initialized. Call initialize() first.");
    return;
  }

  const state = getVisitorState();
  if (!state.visitorId) {
    console.warn("[AnswelSDK] No visitor ID available");
    return;
  }

  setUser(user);

  await identifyVisitorApi({
    visitorId: state.visitorId,
    sessionToken: state.sessionToken ?? undefined,
    user,
    device: getDeviceInfo(),
  });

  emitEvent("visitor_identified", { user });
}

export async function logoutSession(): Promise<void> {
  if (!answelSDKState.isSDKInitialized) {
    return;
  }

  stopHeartbeat();
  stopRefreshTimer();
  clearUser();

  const state = getVisitorState();
  if (state.sessionToken) {
    revokeSessionApi({ sessionToken: state.sessionToken }).catch(console.error);
  }
  clearSessionToken();

  await clearPersistedSessionId();
  await clearPersistedVisitorId();
  await clearPersistedSessionToken();

  const newSessionId = generateSessionId();
  await persistSessionId(newSessionId);
  setSessionId(newSessionId);

  const device = getDeviceInfo();
  const bootResult = await bootSessionApi({
    sessionId: newSessionId,
    device,
    clientPlatform: mobileClientPlatform(),
    clientType: "mobile_sdk",
    clientVersion: REACT_NATIVE_SDK_VERSION,
    clientIdentifier: "@answel/react-native-sdk",
  });

  const visitorId = bootResult.visitor._id as VisitorId;
  setVisitorId(visitorId);
  setSessionToken(bootResult.sessionToken);
  setSessionExpiresAt(bootResult.expiresAt);
  await persistVisitorId(visitorId);
  await persistSessionToken(bootResult.sessionToken, bootResult.expiresAt);
  scheduleRefresh(bootResult.expiresAt);
  startHeartbeat(visitorId);
}

export const sessionService: SessionServiceContract = {
  initializeSession,
  identifyUser,
  logoutSession,
};
