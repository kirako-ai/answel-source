import { registerForPushNotifications, unregisterPushNotifications } from "../push";
import { answelSDKState } from "./state";
import type { PushServiceContract } from "./contracts";

function warnIfNotInitialized(): boolean {
  if (!answelSDKState.isSDKInitialized) {
    console.warn("[AnswelSDK] SDK not initialized. Call initialize() first.");
    return true;
  }
  return false;
}

export async function registerForPush(): Promise<string | null> {
  if (warnIfNotInitialized()) {
    return null;
  }
  return registerForPushNotifications();
}

export async function unregisterFromPush(): Promise<boolean> {
  if (warnIfNotInitialized()) {
    return false;
  }
  return unregisterPushNotifications();
}

export const pushService: PushServiceContract = {
  registerForPush,
  unregisterFromPush,
};
